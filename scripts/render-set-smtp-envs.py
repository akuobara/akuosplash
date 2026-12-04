#!/usr/bin/env python3
"""Setea las 5 env vars de SMTP en Render vía el endpoint per-key (upsert seguro, no wipea otras vars).

PUT /services/{id}/env-vars/{key}  body: {"value": "..."}
Cada llamada upserta UNA variable sin tocar el resto. No imprime values (solo <set>).
"""
import json, sys, urllib.request, urllib.error

RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7"
SERVICE_ID = "srv-dbh705uc6qcc73fqd620"
H = {"Authorization": f"Bearer {RENDER_KEY}", "Accept": "application/json", "Content-Type": "application/json"}

# Las 5 variables de SMTP (Gmail/Workspace — auth con contacto@akuosplash.cl + App Password).
SMTP_VARS = {
    "SMTP_HOST": "smtp.gmail.com",
    "SMTP_PORT": "587",
    "SMTP_USER": "contacto@akuosplash.cl",
    "SMTP_PASS": "kood vieb qzks tqgo",
    "SMTP_FROM": "AkuoSplash <noreply@akuosplash.cl>",
}


def put_env(key, value):
    url = f"https://api.render.com/v1/services/{SERVICE_ID}/env-vars/{key}"
    data = json.dumps({"value": value}).encode()
    req = urllib.request.Request(url, data=data, method="PUT", headers=H)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = json.loads(r.read())
            ev = body.get("envVar", body)
            return r.status, ev.get("key"), "set"
    except urllib.error.HTTPError as e:
        return e.code, key, e.read().decode()[:200]


ok, fail = 0, 0
for key, value in SMTP_VARS.items():
    st, k, msg = put_env(key, value)
    if st in (200, 201):
        print(f"  ✓ {key} = <set>  (HTTP {st})")
        ok += 1
    else:
        print(f"  ✗ {key}  HTTP {st}: {msg}")
        fail += 1

print(f"\n{ok}/5 seteadas, {fail} fallidas.")
if fail:
    sys.exit(1)
print("→ Toman efecto en el próximo deploy (disparar deploy ahora).")
