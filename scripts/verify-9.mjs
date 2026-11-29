import fs from "node:fs";
import { createClient } from "@libsql/client";
const SRC = fs.readFileSync("scripts/create-render-service.py","utf8");
const grab = (re) => (SRC.match(re)||[])[1];
const db = createClient({ url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/), authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/) });
const tokens = {
  "① Aprobada crédito":        "01ab1af24508b0c71816d8ed3cccb9ea3fae94c739d1b4b13cad32c403af1b2d",
  "② Aprobada con cuotas":     "01abd718bfded45ce3ea9f57262ebd2b05781eb83c7a01f2ee94b7cfbc903482",
  "③ Aprobada débito":         "01ab36e6ee2847e4d2153b491d2af0486c989f4e3e312afb338f1af70023513f",
  "④ Rechazada crédito":       "01ab8ba06b5a05ea74875cbd1804ca6b3bc97a8c4ecb0358561a292aaf500cdf",
  "⑤ Rechazada débito":        "01ab476af61646ae2d5b250a6729d102f64a2e061339ee02bc269c30dfb8fc03",
  "⑥ Anulada desde formulario":"01ab099cdae18bd0217b90530a4f3c8374d78d834da718075d986e0aa0db15f4",
  "⑦ Reembolsada parcial":     "01abc792c6b505c915d3a9b305b13cc62ddc14d11d4be1acf6f4a064fd5276bf",
  "⑧ Reembolsada total":       "01abfaf218309bcd18d06a6700202ab207399ba009ae0a8800adf627ab383e44",
  "⑨ Timeout":                 "01ab65a08b3203b017402ca9ce43c18f56007e3b901aa467ddab22bab93e06d2",
};
for (const [caso, tok] of Object.entries(tokens)) {
  const r = await db.execute({ sql: "SELECT status, paymentTypeCode, responseCode, refundType, cardLast4, amount FROM TransbankTxLog WHERE tokenWs=?", args: [tok] });
  const row = r.rows[0];
  console.log(caso.padEnd(28), "| DB:", String(row?.status).padEnd(12), "| pago:", String(row?.paymentTypeCode||"—").padEnd(3), "| refund:", String(row?.refundType||"—").padEnd(10), "| ult4:", String(row?.cardLast4||"—"), "| $"+row?.amount);
}
