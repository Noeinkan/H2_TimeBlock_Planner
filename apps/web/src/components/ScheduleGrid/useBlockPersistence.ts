import { useEffect, useRef } from "react";
import { api, ApiError, errorMessage } from "../../api/client";
import type { Block } from "../../types";
import { londonDateOf, utcFromLondonMinutes } from "../../lib/tz";
import { useToast } from "../toast/toastContext";
import { blocksOverlap } from "./overlap";

interface Options {
  date: string;
  blocks: Block[];
  onBlocksChange: (blocks: Block[]) => void;
  refresh?: () => Promise<void> | void;
}

/**
 * Create / move / promote / delete calls for the grid. Every result is merged
 * into the latest block list (not the one captured when the call started), so
 * two requests in flight can't overwrite each other's result.
 */
export function useBlockPersistence({ date, blocks, onBlocksChange, refresh }: Options) {
  const toast = useToast();
  const blocksRef = useRef<Block[]>(blocks);
  blocksRef.current = blocks;
  const dateRef = useRef(date);
  dateRef.current = date;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Latest move request per block: a slow response to an earlier drag of the
  // same block must not snap it back over a newer position.
  const latestMove = useRef(new Map<number, number>());
  const moveSeq = useRef(0);

  const upsert = (block: Block) => {
    const current = blocksRef.current;
    const next = current.some((b) => b.id === block.id)
      ? current.map((b) => (b.id === block.id ? block : b))
      : [...current, block];
    blocksRef.current = next;
    onBlocksChange(next);
  };

  const fail = async (e: unknown) => {
    toast.show(errorMessage(e, "Could not save the block"), { kind: "error" });
    // 409 means the server's copy of the day differs from ours.
    if (e instanceof ApiError && e.status === 409 && refresh) await refresh();
  };

  const conflictFree = (startMin: number, endMin: number, excludeId?: number) => {
    const conflict = blocksOverlap(blocksRef.current, startMin, endMin, excludeId);
    if (conflict) {
      toast.show(`Overlaps with "${conflict.title || "Untitled"}"`, { kind: "error" });
      return false;
    }
    return true;
  };

  const times = (startMin: number, endMin: number) => ({
    start_utc: utcFromLondonMinutes(date, startMin),
    end_utc: utcFromLondonMinutes(date, endMin),
  });

  const create = async (
    startMin: number,
    endMin: number,
    fields: Partial<Pick<Block, "title" | "category" | "notes" | "linear_issue_id" | "linear_identifier">> = {}
  ): Promise<Block | null> => {
    if (!conflictFree(startMin, endMin)) return null;
    try {
      const created = await api.createBlock({
        date,
        ...times(startMin, endMin),
        title: "New block",
        category: "shallow",
        ...fields,
      });
      upsert(created);
      return created;
    } catch (e) {
      await fail(e);
      return null;
    }
  };

  const move = async (block: Block, startMin: number, endMin: number): Promise<Block | null> => {
    if (!conflictFree(startMin, endMin, block.id)) return null;
    const seq = ++moveSeq.current;
    latestMove.current.set(block.id, seq);
    try {
      const updated = await api.updateBlock(block.id, times(startMin, endMin));
      if (latestMove.current.get(block.id) !== seq) return null;
      upsert(updated);
      return updated;
    } catch (e) {
      if (latestMove.current.get(block.id) === seq) await fail(e);
      return null;
    }
  };

  const promote = async (
    itemId: number,
    title: string,
    startMin: number,
    endMin: number
  ): Promise<Block | null> => {
    if (!conflictFree(startMin, endMin)) return null;
    try {
      const block = await api.promoteInbox(itemId, {
        ...times(startMin, endMin),
        title,
        category: "shallow",
      });
      upsert(block);
      return block;
    } catch (e) {
      await fail(e);
      return null;
    }
  };

  const restore = async (block: Block) => {
    try {
      const created = await api.createBlock({
        date: londonDateOf(block.start_utc),
        start_utc: block.start_utc,
        end_utc: block.end_utc,
        title: block.title,
        category: block.category,
        notes: block.notes,
        linear_issue_id: block.linear_issue_id,
        linear_identifier: block.linear_identifier,
      });
      // New blocks start as planned; every other status is one step from there.
      const restored =
        block.status === "planned"
          ? created
          : await api.updateBlock(created.id, { status: block.status });
      // The grid may be showing another date by now, or be gone altogether.
      if (alive.current && dateRef.current === londonDateOf(block.start_utc)) upsert(restored);
      toast.show("Block restored", { kind: "success" });
    } catch (e) {
      toast.show(errorMessage(e, "Could not restore the block"), { kind: "error" });
    }
  };

  const remove = async (block: Block): Promise<boolean> => {
    try {
      await api.deleteBlock(block.id);
      const next = blocksRef.current.filter((b) => b.id !== block.id);
      blocksRef.current = next;
      onBlocksChange(next);
      toast.show(`Deleted "${block.title || "Untitled"}"`, {
        action: { label: "Undo", onClick: () => void restore(block) },
      });
      return true;
    } catch (e) {
      toast.show(errorMessage(e, "Could not delete the block"), { kind: "error" });
      return false;
    }
  };

  return { blocksRef, upsert, create, move, promote, remove };
}
