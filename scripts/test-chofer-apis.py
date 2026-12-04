#!/usr/bin/env python3
"""Testea todos los endpoints GET de los tabs del chofer tras login vía API."""
import json, urllib.request, urllib.error, http.cookiejar

BASE = "https://akuosplash.onrender.com"
EMAIL = "chofertest1@akuosplash.test"
PASS = "AkuoTest123!"

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))

# 1) Login
try:
    req = urllib.request.Request(f"{BASE}/api/akuosplash/auth/login",
        data=json.dumps({"email": EMAIL, "password": PASS}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    resp = opener.open(req, timeout=30)
    body = json.loads(resp.read())
    print(f"LOGIN: {body.get('user',{}).get('email')} rol={body.get('user',{}).get('rol')} activo={body.get('user',{}).get('activo')}")
    print(f"  cookies: {[c.name for c in cj]}")
except Exception as e:
    print(f"LOGIN FALLO: {e}")
    raise SystemExit(1)

# 2) Endpoints GET que usan los tabs
ENDPOINTS = [
    ("Panel/Pedidos", "/api/akuosplash/vueltas/activa"),
    ("Panel/multi", "/api/akuosplash/configuracion"),
    ("Panel/Entregas", "/api/akuosplash/entregas"),
    ("Panel/Gastos", "/api/akuosplash/gastos"),
    ("Camiones", "/api/akuosplash/vehiculos"),
    ("Choferes", "/api/akuosplash/usuarios"),
    ("Pedidos", "/api/akuosplash/pedidos"),
    ("Clientes", "/api/akuosplash/clientes"),
    ("Recurrentes", "/api/akuosplash/pedidos-recurrentes"),
    ("Historial/Vueltas", "/api/akuosplash/vueltas"),
    ("Liquidación/resumen", "/api/akuosplash/liquidacion/resumen-mensual"),
    ("Liquidación/periodo", "/api/akuosplash/liquidacion/periodo"),
    ("Liquidación/reporte", "/api/akuosplash/reportes/liquidacion"),
    ("Pagos", "/api/akuosplash/pagos"),
]
print("\n=== ENDPOINTS GET como chofer ===")
for label, path in ENDPOINTS:
    try:
        req = urllib.request.Request(f"{BASE}{path}", headers={"Accept": "application/json"}, method="GET")
        r = opener.open(req, timeout=30)
        data = json.loads(r.read())
        # contar items clave
        keys = list(data.keys()) if isinstance(data, dict) else []
        counts = []
        for k in ("clientes","pedidos","recurrentes","gastos","camiones","vehiculos","usuarios","vueltas","entregas","pagos","configuracion","vuelta","resumen"):
            if k in data:
                v = data[k]
                n = len(v) if isinstance(v, list) else ("obj" if isinstance(v, dict) else v)
                counts.append(f"{k}={n}")
        snippet = ", ".join(counts) if counts else (", ".join(keys[:4]) if keys else "(empty)")
        print(f"  [{label:22}] {r.status} {path:42} → {snippet}")
    except urllib.error.HTTPError as e:
        err = ""
        try: err = json.loads(e.read()).get("error","")[:60]
        except: err = ""
        print(f"  [{label:22}] {e.code} {path:42} → ❌ {err}")
    except Exception as e:
        print(f"  [{label:22}] ERR {path:42} → {str(e)[:60]}")
