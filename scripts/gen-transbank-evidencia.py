# -*- coding: utf-8 -*-
"""Genera el PDF de evidencia de certificación Webpay Plus para Transbank.
Cuerpo (ReportLab + TOC) + portada (HTML/Playwright) → merge final.
"""
import os, sys, hashlib, subprocess

sys.path.insert(0, "/home/z/my-project/skills/pdf/scripts")
from pdf import install_font_fallback

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import inch, mm
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether, CondPageBreak,
)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import registerFontFamily

FONT_DIR = "/usr/share/fonts"
pdfmetrics.registerFont(TTFont("NotoSerifSC", f"{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Regular.ttf"))
pdfmetrics.registerFont(TTFont("NotoSerifSC-Bold", f"{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Bold.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif", f"{FONT_DIR}/truetype/freefont/FreeSerif.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-Bold", f"{FONT_DIR}/truetype/freefont/FreeSerifBold.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-Italic", f"{FONT_DIR}/truetype/freefont/FreeSerifItalic.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-BoldItalic", f"{FONT_DIR}/truetype/freefont/FreeSerifBoldItalic.ttf"))
pdfmetrics.registerFont(TTFont("DejaVuSans", f"{FONT_DIR}/truetype/dejavu/DejaVuSansMono.ttf"))
registerFontFamily("NotoSerifSC", normal="NotoSerifSC", bold="NotoSerifSC-Bold")
registerFontFamily("FreeSerif", normal="FreeSerif", bold="FreeSerif-Bold",
                   italic="FreeSerif-Italic", boldItalic="FreeSerif-BoldItalic")
registerFontFamily("DejaVuSans", normal="DejaVuSans", bold="DejaVuSans")
install_font_fallback()

# ━━ Cascade Palette (minimal) ━━
PAGE_BG       = colors.HexColor("#f2f2f1")
SECTION_BG    = colors.HexColor("#f0f0ee")
CARD_BG       = colors.HexColor("#ececea")
TABLE_STRIPE  = colors.HexColor("#f3f2f0")
HEADER_FILL   = colors.HexColor("#5a5136")
BORDER        = colors.HexColor("#d9d3c3")
ACCENT        = colors.HexColor("#96771b")
TEXT_PRIMARY  = colors.HexColor("#1a1917")
TEXT_MUTED    = colors.HexColor("#88857e")
SEM_SUCCESS   = colors.HexColor("#418156")
SEM_ERROR     = colors.HexColor("#b24f46")
SEM_INFO      = colors.HexColor("#426c95")
SEM_WARNING   = colors.HexColor("#977f4f")

TABLE_HEADER_COLOR = HEADER_FILL
TABLE_ROW_ODD = TABLE_STRIPE

# ━━ Estilos ━━
h1_style = ParagraphStyle("h1", fontName="FreeSerif", fontSize=15, leading=20,
                          textColor=HEADER_FILL, spaceBefore=16, spaceAfter=8)
h2_style = ParagraphStyle("h2", fontName="FreeSerif", fontSize=12, leading=16,
                          textColor=TEXT_PRIMARY, spaceBefore=12, spaceAfter=6)
body_style = ParagraphStyle("body", fontName="FreeSerif", fontSize=10.5, leading=16,
                            textColor=TEXT_PRIMARY, alignment=TA_JUSTIFY, spaceAfter=8)
body_left = ParagraphStyle("bodyL", parent=body_style, alignment=TA_LEFT)
cell_style = ParagraphStyle("cell", fontName="FreeSerif", fontSize=9.5, leading=13,
                            textColor=TEXT_PRIMARY, alignment=TA_LEFT)
cell_label = ParagraphStyle("cellL", parent=cell_style, fontName="FreeSerif-Bold")
cell_mono = ParagraphStyle("mono", fontName="DejaVuSans", fontSize=7.5, leading=11,
                           textColor=TEXT_PRIMARY, alignment=TA_LEFT)
th_style = ParagraphStyle("th", fontName="FreeSerif-Bold", fontSize=9.5, leading=13,
                          textColor=colors.white, alignment=TA_LEFT)
th_center = ParagraphStyle("thC", parent=th_style, alignment=TA_CENTER)
cell_center = ParagraphStyle("cellC", parent=cell_style, alignment=TA_CENTER)

AVAIL = A4[0] - 2.0 * inch  # ≈ 451pt

# ━━ Helpers ━━
def fmt_amount(n):
    return "$" + f"{n:,.0f}".replace(",", ".")

def fmt_date(iso):
    if not iso:
        return "N/A"
    s = iso.replace("Z", "")
    d, t = s.split("T")
    return f"{d} {t.split('.')[0]} UTC"

def fmt_token(t):
    if not t:
        return "—"
    return "<br/>".join(t[i:i+32] for i in range(0, len(t), 32))

PAY_TYPE = {"VN": "Crédito (sin cuotas)", "VD": "Débito", "VP": "Prepago",
            "NC": "Crédito con cuotas", "VC": "Crédito con cuotas"}

CARD_NAME = {
    "6623": "VISA crédito",
    "0568": "Mastercard crédito",
    "7763": "Redcompra débito",
    "9480": "Mastercard prepago",
}

def status_cell(status):
    if status == "AUTHORIZED":
        c = SEM_SUCCESS
    elif status == "FAILED":
        c = SEM_ERROR
    elif status == "INITIALIZED":
        c = TEXT_MUTED
    else:
        c = TEXT_PRIMARY
    s = ParagraphStyle("st", parent=cell_style, textColor=c, fontName="FreeSerif-Bold")
    label = "INITIALIZED (abortada)" if status == "INITIALIZED" else status
    return Paragraph(label, s)

def add_heading(text, style, level=0):
    key = "h_" + hashlib.md5(text.encode()).hexdigest()[:8]
    p = Paragraph(f'<a name="{key}"/>{text}', style)
    p.bookmark_name = key
    p.bookmark_level = level
    p.bookmark_text = text
    p.bookmark_key = key
    return p

class TocDocTemplate(SimpleDocTemplate):
    def afterFlowable(self, flowable):
        if hasattr(flowable, "bookmark_name"):
            level = getattr(flowable, "bookmark_level", 0)
            text = getattr(flowable, "bookmark_text", "")
            key = getattr(flowable, "bookmark_key", "")
            # +1: la portada se mergea como página 1 antes del cuerpo
            self.notify("TOCEntry", (level, text, self.page + 1, key))

def detail_table(p):
    rows = [
        ("Orden de compra", Paragraph(p["buyOrder"], cell_style)),
        ("Token de transacción", Paragraph(fmt_token(p["tokenWs"]), cell_mono)),
        ("Monto", Paragraph(fmt_amount(p["amount"]), cell_style)),
        ("Plan / Ciclo", Paragraph(p["plan"], cell_style)),
        ("Estado", status_cell(p["status"])),
        ("Código de respuesta", Paragraph(str(p["responseCode"]), cell_style)),
        ("Código de autorización", Paragraph(str(p["authorizationCode"]), cell_style)),
        ("VCI", Paragraph(str(p["vci"]), cell_style)),
        ("Tarjeta", Paragraph(f'{p["cardName"]} (••{p["cardLast4"]})' if p["cardLast4"] else "N/A", cell_style)),
        ("Tipo de pago", Paragraph(f'{p["paymentTypeCode"]}: {PAY_TYPE.get(p["paymentTypeCode"], "N/A")}' if p["paymentTypeCode"] else "N/A", cell_style)),
        ("Cuotas", Paragraph(str(p["installmentsNumber"]), cell_style)),
        ("Fecha de transacción", Paragraph(fmt_date(p["transactionDate"]), cell_style)),
    ]
    if p.get("refundType"):
        rows.append(("Reembolso", Paragraph(f'{p["refundType"]} (anulación total), {fmt_date(p["refundDate"])}', ParagraphStyle("rf", parent=cell_style, textColor=SEM_INFO, fontName="FreeSerif-Bold"))))
    data = [[Paragraph(f"<b>{label}</b>", th_style), val] for label, val in rows]
    cw = [130, AVAIL - 130]
    t = Table(data, colWidths=cw, hAlign="CENTER")
    style = [
        ("BACKGROUND", (0, 0), (0, -1), HEADER_FILL),
        ("BACKGROUND", (1, 0), (1, -1), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    t.setStyle(TableStyle(style))
    return t

def std_table(data, col_widths, header=True):
    t = Table(data, colWidths=col_widths, hAlign="CENTER", repeatRows=1 if header else 0)
    style = [
        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        style += [
            ("BACKGROUND", (0, 0), (-1, 0), TABLE_HEADER_COLOR),
            ("TOPPADDING", (0, 0), (-1, 0), 7),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 7),
        ]
        for i in range(1, len(data)):
            if i % 2 == 1:
                style.append(("BACKGROUND", (0, i), (-1, i), colors.white))
            else:
                style.append(("BACKGROUND", (0, i), (-1, i), TABLE_ROW_ODD))
    t.setStyle(TableStyle(style))
    return t

# ━━ Datos de las 7 pruebas ━━
PRUEBAS = [
    {"num": 1, "titulo": "Crédito sin cuotas — aprobada",
     "desc": "Transacción de crédito VISA sin cuotas, aprobada por Transbank. Esta fue la primera prueba de integración, validando el flujo completo: creación de la transacción, pago en el formulario hosted de Transbank, redirección de retorno y confirmación (commit) exitosa.",
     "buyOrder": "AKS68715326MWX0PZ83",
     "tokenWs": "01abb54b4dfdde4f75c2d07fb1194b59a4ea5ece032bda2f7b7168b41e3fa849",
     "amount": 7990, "plan": "Premium / mensual", "status": "AUTHORIZED",
     "responseCode": "0", "authorizationCode": "1213", "vci": "TSY",
     "cardLast4": "6623", "cardName": "VISA crédito", "paymentTypeCode": "VN",
     "installmentsNumber": "0", "transactionDate": "2026-11-26T03:54:01.589Z",
     "refundType": None, "refundDate": None},
    {"num": 2, "titulo": "Crédito sin cuotas — rechazada",
     "desc": "Transacción de crédito Mastercard sin cuotas, rechazada por Transbank. Se utilizó la tarjeta de prueba Mastercard 5186 0595 5959 0568, que el ambiente de integración devuelve como rechazada (response_code -1). El flujo completo se ejecutó hasta el commit, que retornó status FAILED.",
     "buyOrder": "AKS6T0Q21ZGMWX2B9PD",
     "tokenWs": "01ab5b0b52b41d1c5ce6321e4dd708cfb0bd0c874c938b4a7bf80d80a2e2c4fd",
     "amount": 7990, "plan": "Premium / mensual", "status": "FAILED",
     "responseCode": "-1", "authorizationCode": "000000", "vci": "TSN",
     "cardLast4": "0568", "cardName": "Mastercard crédito", "paymentTypeCode": "VN",
     "installmentsNumber": "0", "transactionDate": "2026-11-26T04:38:33.926Z",
     "refundType": None, "refundDate": None},
    {"num": 3, "titulo": "Crédito con cuotas — aprobada",
     "desc": "Transacción de crédito VISA con cuotas, aprobada por Transbank. Se utilizó la tarjeta VISA 4051 8842 7777 6623 seleccionando 6 cuotas (payment_type_code NC, installments_number 6). El commit retornó status AUTHORIZED con código de autorización 1213.",
     "buyOrder": "AKSRUV33U8EMWX1G826",
     "tokenWs": "01abeadce9541c641b7ef6a12551b841c540866e78f20c89a7cec0158e63034e",
     "amount": 23990, "plan": "Pro / mensual", "status": "AUTHORIZED",
     "responseCode": "0", "authorizationCode": "1213", "vci": "TSY",
     "cardLast4": "6623", "cardName": "VISA crédito", "paymentTypeCode": "NC",
     "installmentsNumber": "6", "transactionDate": "2026-11-26T04:14:25.455Z",
     "refundType": None, "refundDate": None},
    {"num": 4, "titulo": "Débito — aprobada",
     "desc": "Transacción de débito aprobada por Transbank. Se utilizó la tarjeta Redcompra débito 4051 8842 3993 7763 (payment_type_code VD). El commit retornó status AUTHORIZED con código de autorización 1415. Se intentó previamente con una tarjeta Visa prepago, pero el formulario de Transbank la rechazó (ver Observaciones).",
     "buyOrder": "AKSEU42EBG7MWX1K4YM",
     "tokenWs": "01ab8636bc8f1fbda7629a39a7179b59ac3c55fe187a202758c337ca8c5b1889",
     "amount": 7990, "plan": "Premium / mensual", "status": "AUTHORIZED",
     "responseCode": "0", "authorizationCode": "1415", "vci": "TSY",
     "cardLast4": "7763", "cardName": "Redcompra débito", "paymentTypeCode": "VD",
     "installmentsNumber": "0", "transactionDate": "2026-11-26T04:17:28.067Z",
     "refundType": None, "refundDate": None},
    {"num": 5, "titulo": "Prepago — rechazada",
     "desc": "Transacción prepago rechazada por Transbank. Se utilizó la tarjeta Mastercard prepago 5186 1741 1062 9480 (payment_type_code VP), que el ambiente de integración devuelve como rechazada (response_code -1). El commit retornó status FAILED.",
     "buyOrder": "AKS6T0Q21ZGMWX1P8AL",
     "tokenWs": "01ab41865a9616b57573bcea6cb126ee8e30742348f64f44248367ca93211bb4",
     "amount": 7990, "plan": "Premium / mensual", "status": "FAILED",
     "responseCode": "-1", "authorizationCode": "000000", "vci": "TSY",
     "cardLast4": "9480", "cardName": "Mastercard prepago", "paymentTypeCode": "VP",
     "installmentsNumber": "0", "transactionDate": "2026-11-26T04:21:25.712Z",
     "refundType": None, "refundDate": None},
    {"num": 6, "titulo": "Cancelada por el usuario",
     "desc": "Transacción abortada por el usuario en el formulario hosted de Transbank. Se inició la transacción (creación + redirección a Transbank), pero el usuario canceló antes de completar el pago. Transbank redirigió de retorno sin token_ws, por lo que no se ejecutó el commit. La transacción queda en estado INITIALIZED.",
     "buyOrder": "AKS6T0Q21ZGMWX1U81S",
     "tokenWs": "01ab4a9e26d677cd3d78aaca2b81557a70936c4776fc424320304d47aa33711e",
     "amount": 7990, "plan": "Premium / mensual", "status": "INITIALIZED",
     "responseCode": "N/A", "authorizationCode": "N/A", "vci": "N/A",
     "cardLast4": None, "cardName": "N/A", "paymentTypeCode": None,
     "installmentsNumber": "N/A", "transactionDate": None,
     "createdAt": "2026-11-26T04:25:19.436Z",
     "refundType": None, "refundDate": None},
    {"num": 7, "titulo": "Anulación total (reembolso)",
     "desc": "Transacción de crédito VISA sin cuotas aprobada y posteriormente reembolsada (anulación total). Se utilizó la tarjeta VISA 4051 8842 7777 6623 (payment_type_code VN). Tras la confirmación (status AUTHORIZED), se ejecutó el reembolso vía el endpoint POST /transactions/{token}/refunds, retornando type REVERSED (reversa total).",
     "buyOrder": "AKS6T0Q21ZGMWX1YZVP",
     "tokenWs": "01aba997cf7d3ed5d79b489ce3c97257a637a20c3124ec02e05d771493ff1ba0",
     "amount": 23990, "plan": "Pro / mensual", "status": "AUTHORIZED",
     "responseCode": "0", "authorizationCode": "1213", "vci": "TSY",
     "cardLast4": "6623", "cardName": "VISA crédito", "paymentTypeCode": "VN",
     "installmentsNumber": "0", "transactionDate": "2026-11-26T04:29:01.922Z",
     "refundType": "REVERSED", "refundDate": "2026-11-26T04:44:23Z"},
]

SUMMARY = [
    ("Prueba", "Escenario", "Tarjeta", "Resultado", "Monto"),
    ("1", "Crédito sin cuotas — aprobada", "VISA ••6623", "AUTHORIZED", "$7.990"),
    ("2", "Crédito sin cuotas — rechazada", "MC ••0568", "FAILED", "$7.990"),
    ("3", "Crédito con cuotas — aprobada", "VISA ••6623", "AUTHORIZED", "$23.990"),
    ("4", "Débito — aprobada", "Redcompra ••7763", "AUTHORIZED", "$7.990"),
    ("5", "Prepago — rechazada", "MC ••9480", "FAILED", "$7.990"),
    ("6", "Cancelada por el usuario", "N/A", "ABORTADA", "$7.990"),
    ("7", "Anulación total (reembolso)", "VISA ••6623", "REVERSED", "$23.990"),
]

TECH = [
    ("Código de comercio", "597055555532"),
    ("Ambiente", "Integración (webpay3gint.transbank.cl)"),
    ("API Webpay Plus", "v1.2 (/rswebpaytransaction/api/webpay/v1.2/transactions)"),
    ("Endpoint creación", "POST /transactions"),
    ("Endpoint confirmación", "PUT /transactions/{token}"),
    ("Endpoint estado", "GET /transactions/{token}"),
    ("Endpoint reembolso", "POST /transactions/{token}/refunds"),
    ("URL creación (returnUrl entrada)", "https://akuosplash.cl/api/akuosplash/subscription/transbank/create"),
    ("URL de retorno (returnUrl)", "https://akuosplash.cl/api/akuosplash/subscription/transbank/return"),
    ("Endpoint reembolso (propio)", "https://akuosplash.cl/api/akuosplash/subscription/transbank/refund"),
    ("SDK de referencia", "transbank-sdk v6.1.1 (Node.js)"),
    ("Framework", "Next.js 16 + TypeScript"),
    ("Persistencia", "TransbankTxLog (registro de cada transacción de prueba)"),
]

def build_story():
    story = []
    # TOC
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle("toc0", fontName="FreeSerif", fontSize=11, leading=18, leftIndent=10),
        ParagraphStyle("toc1", fontName="FreeSerif", fontSize=10, leading=15, leftIndent=28),
    ]
    story.append(Paragraph("<b>Índice</b>", ParagraphStyle("tocTitle", fontName="FreeSerif-Bold", fontSize=18, leading=24, textColor=HEADER_FILL, spaceAfter=14)))
    story.append(toc)
    story.append(PageBreak())

    # §1 Resumen ejecutivo
    story.append(add_heading("§1. Resumen ejecutivo", h1_style, level=0))
    story.append(Paragraph(
        "El presente documento consolida la evidencia técnica de las siete transacciones de prueba requeridas por Transbank para la certificación del comercio akuosplash (código de comercio 597055555532) en ambiente de integración. Cada transacción se ejecutó siguiendo el flujo completo de Webpay Plus: creación de la transacción, pago en el formulario hosted de Transbank, redirección de retorno y confirmación (commit).",
        body_style))
    story.append(Paragraph(
        "Las siete pruebas cubren los escenarios exigidos: crédito sin cuotas aprobada y rechazada, crédito con cuotas, débito aprobada, prepago rechazada, cancelación por el usuario y anulación total (reembolso). Para cada una se registra el token de transacción (token_ws), orden de compra, monto, estado, código de respuesta, código de autorización, VCI, tipo de tarjeta y tipo de pago, junto con la fecha exacta de la transacción. El token_ws es el identificador que Transbank utiliza para verificar cada prueba en el formulario de solicitud de producción.",
        body_style))
    story.append(Spacer(1, 8))
    # Tabla resumen
    sdata = []
    for i, row in enumerate(SUMMARY):
        if i == 0:
            sdata.append([Paragraph(f"<b>{c}</b>", th_center if j in (0, 4) else th_style) for j, c in enumerate(row)])
        else:
            res = row[3]
            if res in ("AUTHORIZED",):
                rc = SEM_SUCCESS
            elif res in ("FAILED",):
                rc = SEM_ERROR
            elif res == "REVERSED":
                rc = SEM_INFO
            else:
                rc = TEXT_MUTED
            rs = ParagraphStyle("rs", parent=cell_center, textColor=rc, fontName="FreeSerif-Bold")
            sdata.append([
                Paragraph(row[0], cell_center),
                Paragraph(row[1], cell_style),
                Paragraph(row[2], cell_style),
                Paragraph(res, rs),
                Paragraph(row[4], cell_center),
            ])
    cw = [42, 175, 95, 78, 61]
    story.append(std_table(sdata, cw))
    story.append(Spacer(1, 6))
    story.append(Paragraph("Tabla 1. Resumen de las siete pruebas de certificación.", ParagraphStyle("cap", fontName="FreeSerif-Italic", fontSize=8.5, leading=11, textColor=TEXT_MUTED, alignment=TA_CENTER)))

    # §2 Datos técnicos
    story.append(add_heading("§2. Datos técnicos de la integración", h1_style, level=0))
    story.append(Paragraph(
        "La integración utiliza la API REST de Webpay Plus v1.2 sobre el ambiente de integración de Transbank (webpay3gint.transbank.cl). El código de comercio 597055555532 corresponde al comercio de prueba estándar de Transbank. La URL de retorno apunta al endpoint de la aplicación akuosplash desplegada en Render, que se encarga de confirmar la transacción y registrarla en la tabla TransbankTxLog para fines de auditoría y certificación.",
        body_style))
    story.append(Spacer(1, 6))
    tdata = [[Paragraph(f"<b>{l}</b>", th_style), Paragraph(v, cell_style)] for l, v in TECH]
    tt = Table(tdata, colWidths=[170, AVAIL - 170], hAlign="CENTER")
    tt.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), HEADER_FILL),
        ("BACKGROUND", (1, 0), (1, -1), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(tt)
    story.append(Spacer(1, 6))
    story.append(Paragraph("Tabla 2. Parámetros técnicos de la integración Webpay Plus.", ParagraphStyle("cap2", fontName="FreeSerif-Italic", fontSize=8.5, leading=11, textColor=TEXT_MUTED, alignment=TA_CENTER)))

    # §3 Detalle de las transacciones
    story.append(add_heading("§3. Detalle de las transacciones de prueba", h1_style, level=0))
    story.append(Paragraph(
        "A continuación se detalla cada una de las siete transacciones de prueba con los datos completos retornados por Transbank. El token de transacción (token_ws) se presenta en su formato completo de 64 caracteres, ya que es el valor que Transbank solicita en el formulario de solicitud de producción para verificar cada prueba.",
        body_style))
    for p in PRUEBAS:
        story.append(CondPageBreak(120))
        story.append(add_heading(f'§3.{p["num"]}. Prueba {p["num"]}: {p["titulo"]}', h2_style, level=1))
        story.append(Paragraph(p["desc"], body_style))
        story.append(Spacer(1, 4))
        story.append(detail_table(p))
        story.append(Spacer(1, 10))

    # §4 Observaciones
    story.append(add_heading("§4. Observaciones", h1_style, level=0))
    story.append(Paragraph(
        "Durante la ejecución de las pruebas se detectaron dos situaciones que se documentan a continuación para transparencia del proceso de certificación: el rechazo de la tarjeta Visa prepago en el formulario de Transbank y un error en el endpoint de reembolso que fue corregido.",
        body_style))
    story.append(add_heading("§4.1. Tarjeta Visa prepago no aceptada", h2_style, level=1))
    story.append(Paragraph(
        "Al intentar ejecutar la Prueba 4 (débito o prepago aprobada) con la tarjeta Visa prepago 4051 8860 0005 6590, el formulario hosted de Transbank rechazó la tarjeta con el mensaje «ingrese otra tarjeta», sin llegar a procesar la transacción. Por ello, la Prueba 4 se completó con la tarjeta Redcompra débito 4051 8842 3993 7763, que es una alternativa válida para el escenario de débito aprobado exigido por Transbank. La transacción resultante (AKSEU42EBG7MWX1K4YM) retornó status AUTHORIZED con código de autorización 1415.",
        body_style))
    story.append(add_heading("§4.2. Corrección del endpoint de reembolso", h2_style, level=1))
    story.append(Paragraph(
        "Durante la Prueba 7 (anulación total), el primer intento de reembolso devolvió un error HTTP 404 «Resource not found» por parte de Transbank. La causa fue un error en la implementación: el endpoint utilizaba el path /transactions/{token}/refund (singular). Tras verificar el SDK oficial transbank-sdk v6.1.1, se confirmó que el endpoint correcto es /transactions/{token}/refunds (plural). Se corrigió la implementación, se desplegó la nueva versión y el reembolso se ejecutó correctamente, retornando type REVERSED (reversa total de la transacción).",
        body_style))
    story.append(add_heading("§4.3. Intento duplicado en la Prueba 5", h2_style, level=1))
    story.append(Paragraph(
        "La Prueba 5 (prepago rechazada) se ejecutó dos veces: las transacciones AKS6T0Q21ZGMWX1P8AL y AKS6T0Q21ZGMWX1ROJL, ambas con la tarjeta Mastercard prepago 9480 y ambas con resultado FAILED (response_code -1). En este documento se reporta la primera (AKS6T0Q21ZGMWX1P8AL) como evidencia de la Prueba 5. La segunda corresponde a un reintento del operador y se omite del reporte principal.",
        body_style))

    # §5 Conclusión
    story.append(add_heading("§5. Conclusión", h1_style, level=0))
    story.append(Paragraph(
        "Las siete transacciones de prueba requeridas por Transbank para la certificación del comercio akuosplash se ejecutaron satisfactoriamente en ambiente de integración. Los escenarios de crédito aprobado y rechazado, crédito con cuotas, débito, prepago rechazado, cancelación por el usuario y anulación total quedan documentados con su token_ws completo, orden de compra, monto, estado y código de autorización. La evidencia presentada en este documento es la requerida por el formulario de solicitud de producción de Transbank.",
        body_style))
    story.append(Paragraph(
        "El único incidente relevante —el error 404 en el endpoint de reembolso— fue diagnosticado y corregido (path /refunds plural, confirmado contra el SDK oficial), y la Prueba 7 se completó con un reembolso tipo REVERSED. La integración se encuentra lista para el paso a producción.",
        body_style))
    return story

def main():
    out_dir = "/home/z/my-project/download"
    os.makedirs(out_dir, exist_ok=True)
    body_pdf = "/home/z/my-project/scripts/transbank-body.pdf"
    cover_html = "/home/z/my-project/scripts/transbank-cover.html"
    cover_pdf = "/home/z/my-project/scripts/transbank-cover.pdf"
    final_pdf = os.path.join(out_dir, "Certificacion_Webpay_Plus_Evidencia.pdf")

    doc = TocDocTemplate(
        body_pdf, pagesize=A4,
        leftMargin=1.0*inch, rightMargin=1.0*inch,
        topMargin=1.0*inch, bottomMargin=1.0*inch,
        title="Certificación Webpay Plus — Evidencia de Pruebas",
        author="akuosplash", creator="akuosplash",
        subject="Evidencia de pruebas de integración Transbank Webpay Plus",
    )
    doc.multiBuild(build_story())
    print(f"✓ Cuerpo PDF generado: {body_pdf}")

    # Renderizar portada
    subprocess.run([
        "node", "/home/z/my-project/skills/pdf/scripts/html2poster.js",
        cover_html, "--output", cover_pdf, "--width", "794px",
    ], check=True)
    print(f"✓ Portada PDF generada: {cover_pdf}")

    # Merge portada + cuerpo
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import RectangleObject
    A4_W, A4_H = 595.28, 841.89
    A4_RECT = RectangleObject([0, 0, A4_W, A4_H])
    writer = PdfWriter()
    cover_page = PdfReader(cover_pdf).pages[0]
    cover_page.mediabox = A4_RECT
    cover_page.cropbox = A4_RECT
    writer.add_page(cover_page)
    for page in PdfReader(body_pdf).pages:
        writer.add_page(page)
    writer.add_metadata({
        "/Title": "Certificación Webpay Plus — Evidencia de Pruebas",
        "/Author": "akuosplash", "/Creator": "akuosplash",
        "/Subject": "Evidencia de pruebas de integración Transbank Webpay Plus",
    })
    with open(final_pdf, "wb") as f:
        writer.write(f)
    print(f"✓ PDF final: {final_pdf}")
    print(f"  páginas: {len(PdfReader(final_pdf).pages)}")

if __name__ == "__main__":
    main()
