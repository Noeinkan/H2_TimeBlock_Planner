# Traefik (host-level)

Add labels to the `web` service or create a dynamic file:

```yaml
http:
  routers:
    tb:
      rule: Host(`your-domain.example`)
      service: tb-web
      entryPoints:
        - websecure
      tls:
        certResolver: letsencrypt
  services:
    tb-web:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:8090
```

Ensure Traefik trusts `X-Forwarded-*` from the internal Caddy if chaining proxies.
