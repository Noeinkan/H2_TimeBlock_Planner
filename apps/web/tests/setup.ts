import "@testing-library/jest-dom";

// Keep the schedule on a single day unless a test opts into a wider viewport
// or clicks the Day / 3 days / Week control. jsdom's default viewport would
// otherwise match the tablet query and change which column a click lands on.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});
