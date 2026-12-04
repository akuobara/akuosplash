#!/usr/bin/env python3
"""Setea RESEND_FROM_EMAIL en Render vía API.

Flujo seguro:
  1. GET /services/{id}/env-vars (response: [{envVar: {key, value}, cursor}]).
  2. Si algún value es NULL/empty → ABORTA (no queremos wipear secretos con un PATCH ciego).
  3. Si RESEND_FROM_EMAIL ya está correcto → no hace nada.
  4. PATCH /services/{id} con todos los env vars (values del GET) + RESEND_FROM_EMAIL nuevo.

Nunca imprime los values (solo <set> / <NULL>).
"""
import json, sys, urllib.request, urllib.error

RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7"
SERVICE_ID = "srv-dbh705uc6qcc73fqd620"
H = {"Authorization": f"Bearer {RENDER_KEY}", "Accept": "application/json", "Content-Type": "application/json"}

KEY_TO_SET = "RESEND_FROM_EMAIL"
VALUE_TO_SET = "noreply@akuosplash.cl"


def render(method, path, body=None):
    url = f"https://api.render.com/v1/{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=H)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:500]


# 1. GET env vars actuales (página única — si hay cursor, traemos hasta 100)
envs = []
cursor = None
for _ in range(5):
    path = f"services/{SERVICE_ID}/env-vars?limit=100" + (f"&cursor={cursor}" if cursor else "")
    st, data = render("GET", path)
    if st != 200:
        print(f"ERROR GET env-vars HTTP {st}: {data}")
        sys.exit(1)
    if not isinstance(data, list):
        print(f"Respuesta inesperada: {str(data)[:200]}")
        sys.exit(1)
    for item in data:
        ev = item.get("envVar") or {}
        if ev.get("key"):
            envs.append({"key": ev["key"], "value": ev.get("value")})
    # paginación
    last_cursor = data[-1].get("cursor") if data else None
    if last_cursor and last_cursor != cursor:
        cursor = last_cursor
    else:
        break

print(f"→ Env vars actuales ({len(envs)}):")
null_keys = []
for e in envs:
    v = e.get("value")
    has_val = v is not None and v != ""
    if not has_val:
        null_keys.append(e["key"])
    print(f"   {e['key']} = {'<set>' if has_val else '<NULL/empty>'}")

if null_keys:
    print(f"\n⚠ ABORT: {len(null_keys)} env var(s) con value NULL/empty: {null_keys}")
    print("  No se hace PATCH para no wipear secretos. Seteá RESEND_FROM_EMAIL a mano en Render (Environment).")
    sys.exit(1)

# 2. ¿Ya está correcto?
existing = next((e for e in envs if e["key"] == KEY_TO_SET), None)
if existing and existing.get("value") == VALUE_TO_SET:
    print(f"\n✓ {KEY_TO_SET} ya está seteado a {VALUE_TO_SET}. Nada que hacer.")
    sys.exit(0)

# 3. PATCH con todos + el nuevo/actualizado
new_envs = [{**e} for e in envs]
if existing:
    for e in new_envs:
        if e["key"] == KEY_TO_SET:
            e["value"] = VALUE_TO_SET
else:
    new_envs.append({"key": KEY_TO_SET, "value": VALUE_TO_SET})

print(f"\n→ PATCH {KEY_TO_SET}={VALUE_TO_SET} (con {len(new_envs)} env vars total)...")
st, resp = render("PATCH", f"services/{SERVICE_ID}", {"envVars": new_envs})
if st not in (200, 201):
    print(f"ERROR PATCH HTTP {st}: {resp}")
    sys.exit(1)
print(f"✓ Env var seteado (HTTP {st}). Toma efecto en el próximo deploy.")
