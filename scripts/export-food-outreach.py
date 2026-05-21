#!/usr/bin/env python3
"""Export food-segment CRM companies with personalized outreach emails."""

from __future__ import annotations

import re
import subprocess
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


ROOT = Path(__file__).resolve().parents[1]
EXPORT_PATH = ROOT / "exports" / "proveedores-alimentos-outreach.xlsx"
SUBJECT = "HTS - reunión presencial / Expo Logisti-k"


@dataclass
class Contact:
    full_name: str
    email: str
    title: str
    phone: str
    position: int


@dataclass
class Company:
    id: str
    name: str
    segment: str
    city: str
    province: str
    notes: str
    contacts: list[Contact] = field(default_factory=list)


WEB_RESEARCH = {
    "AGRIPAC": {
        "url": "https://www.agripacboliviana.com/",
        "summary": "Agripac Boliviana se presenta como especialista en agroquímicos y semillas, con divisiones Hortifrut, Ganadería y Pasturas.",
        "fact": "trabajan con agroquímicos, semillas y divisiones como Hortifrut y Ganadería/Pasturas",
    },
    "ARCOR": {
        "url": "https://www.arcor.com/ar/",
        "summary": "Arcor comunica productos y marcas de alimentos, lanzamientos, promociones y recetas de Arcor Cocina.",
        "fact": "gestionan un portafolio amplio de alimentos, marcas de consumo masivo y recetas asociadas a Arcor Cocina",
    },
    "ARDION S.A.": {
        "url": "https://cafagda.com.ar/mapa.htm",
        "summary": "CAFAGDA referencia a Ardion/Ingredion en Chacabuco como planta vinculada al procesamiento de maíz.",
        "fact": "la planta de Chacabuco aparece referenciada por CAFAGDA dentro del procesamiento de maíz",
    },
    "CEPAS ARGENTINAS S.A.": {
        "url": "https://grupocepas.com/es",
        "summary": "Grupo Cepas se define como líder en bebidas en Argentina y la región, con más de 80 años de historia.",
        "fact": "Grupo Cepas se presenta como líder regional en bebidas, con marcas como Gancia y Terma",
    },
    "CERVECERIA Y MALTERIA QUILMES": {
        "url": "https://www.cerveceriaymalteriaquilmes.com/",
        "summary": "Cervecería y Maltería Quilmes comunica su trayectoria desde 1890 en bebidas.",
        "fact": "Cervecería y Maltería Quilmes comunica una operación cervecera con historia desde 1890",
    },
    "CONGELADOS SAN ISIDRO SRL": {
        "url": "https://www.rochino.com.ar/",
        "summary": "Rochino ofrece pastas y comidas congeladas, con opciones sin TACC y venta online.",
        "fact": "Rochino trabaja pastas y comidas congeladas, incluyendo opciones sin TACC",
    },
    "CORDIS SA": {
        "url": "https://www.cordis.com.ar/",
        "summary": "Cordis se presenta como proveedor de materias primas, aditivos e ingredientes funcionales.",
        "fact": "desarrollan materias primas, aditivos e ingredientes funcionales para la industria",
    },
    "ComandLog Vitalcam RGA TDF": {
        "url": "https://comandlog.com/invierten-26-millones-de-dolares-en-una-planta-de-alimentos-para-animales/",
        "summary": "Com&Log y Vitalcan anunciaron una planta de alimentos para mascotas en Tierra del Fuego con inversión inicial de USD 26 millones.",
        "fact": "Com&Log y Vitalcan anunciaron una planta de alimentos para mascotas en Tierra del Fuego",
    },
    "Cormoran": {
        "url": "https://www.cormoran.com.ar/",
        "summary": "Cormorán se presenta como servicio mayorista de productos secos.",
        "fact": "Cormorán se presenta como mayorista de productos secos",
    },
    "DANONE": {
        "url": "https://careers.danone.com/arg/es/home.html",
        "summary": "Danone Argentina comunica operaciones en lácteos y alimentos de origen vegetal, nutrición especializada, aguas y logística.",
        "fact": "Danone Argentina comunica unidades de lácteos, alimentos de origen vegetal, nutrición especializada, aguas y logística",
    },
    "DELTUIRSTA": {
        "url": "https://chocolatesdelturista.com/",
        "summary": "Chocolates Delturista comunica sabor patagónico desde 1964 y raíces familiares argentinas.",
        "fact": "Chocolates Delturista comunica producción de chocolates patagónicos desde 1964",
    },
    "DREAMCO": {
        "url": "https://dreamco.com.ar/",
        "summary": "Dreamco se presenta como empresa argentina de consumo masivo con marcas de hogar, limpieza y cuidado personal.",
        "fact": "Dreamco se presenta como compañía argentina de consumo masivo con varias marcas propias",
    },
    "DULCES HORAS": {
        "url": "",
        "summary": "La web del CRM no respondió y no se encontró una fuente institucional confiable; se conserva la segmentación CRM como Alimentos en El Palomar.",
        "fact": "figuran en el CRM dentro del rubro alimentos en El Palomar",
    },
    "EAT CATERING": {
        "url": "https://www.eatcatering.com.ar/",
        "summary": "Eat Catering comunica más de 30 años haciendo catering para eventos y experiencias a medida.",
        "fact": "Eat Catering comunica más de 30 años haciendo catering para eventos y experiencias a medida",
    },
    "EDILIOS": {
        "url": "https://ar.todosnegocios.com/edilios-empanadas-02272-43-0719",
        "summary": "La búsqueda pública referencia a Edilios Empanadas en Navarro dentro de comida y venta minorista de alimentos.",
        "fact": "Edilios aparece referenciado en Navarro dentro de comida, empanadas y venta minorista de alimentos",
    },
    "ELCOR SA": {
        "url": "https://www.tonadita.com/grupo-elcor",
        "summary": "Grupo Elcor/Tonadita se presenta como industria láctea dedicada a comercializar productos de alta calidad.",
        "fact": "Grupo Elcor/Tonadita se presenta como industria láctea en crecimiento",
    },
    "FEPASA": {
        "url": "https://fepasa.com.ar/",
        "summary": "FEPASA agrupa las marcas Avear, Cedal y Grillador y comunica procesos, productos y comercio exterior.",
        "fact": "FEPASA comunica sus marcas Avear, Cedal y Grillador dentro de su operación de alimentos",
    },
    "FRUTADOS": {
        "url": "https://frutados.com.ar/",
        "summary": "Frutados fabrica chupetines y bombones de fruta con materias primas seleccionadas.",
        "fact": "Frutados fabrica chupetines y bombones de fruta",
    },
    "GARCIA HERMANOS AGROINDUSTRIAL SRL": {
        "url": "https://www.tregar.com.ar/comercio-exterior/",
        "summary": "Tregar/García Hnos. Agroindustrial está ubicada en la cuenca lechera y abastece Argentina y el mundo con productos lácteos.",
        "fact": "Tregar abastece con productos lácteos desde la cuenca lechera de Gobernador Crespo",
    },
    "GOBAR": {
        "url": "https://www.gobar.com.ar/",
        "summary": "Go Bar comercializa vinos, espirituosas, espumantes, gins, whiskys, cervezas y otras bebidas.",
        "fact": "Go Bar trabaja categorías como vinos, espirituosas, espumantes, gins, whiskys y cervezas",
    },
    "GRANJA TRES ARROYOS": {
        "url": "https://www.grupogta.com.ar/internacional",
        "summary": "Granja Tres Arroyos comunica que exporta 35% de su producción a los cinco continentes.",
        "fact": "Granja Tres Arroyos exporta parte de su producción avícola a los cinco continentes",
    },
    "GRUPO CEPAS": {
        "url": "https://grupocepas.com/es",
        "summary": "Grupo Cepas se define como líder en bebidas en Argentina y la región, con más de 80 años de historia.",
        "fact": "Grupo Cepas se presenta como líder regional en bebidas, con más de 80 años de historia",
    },
    "ILOLAY": {
        "url": "https://www.savencia-fd.com.ar/grupo-savencia-fd-argentina/",
        "summary": "Savencia Fromage & Dairy Argentina comunica que adquirió Ilolay y opera plantas para lácteos como dulce de leche, crema, chocolatada, yogur y leches.",
        "fact": "Ilolay forma parte de Savencia y está asociada a lácteos como dulce de leche, crema, yogur y leches",
    },
    "LEDEVIT S.A": {
        "url": "https://www.ledevit.com/es/inicio",
        "summary": "Ledevit comunica cremas vegetales y productos para repostería, heladería y pastelería profesional.",
        "fact": "Ledevit trabaja cremas vegetales y productos para repostería, heladería y pastelería profesional",
    },
    "LODISER S.A": {
        "url": "https://lodiser.com.ar/",
        "summary": "Lodiser se presenta como empresa alimenticia argentina que provee materias primas a pasteleros, heladeros, chocolateros, chefs e industrias.",
        "fact": "Lodiser provee materias primas para pasteleros, heladeros, chocolateros, chefs e industrias",
    },
    "LOGISU": {
        "url": "https://coto.com.ar/",
        "summary": "La web del CRM apunta a COTO, operación de supermercado y consumo masivo; los contactos usan dominio coto.com.ar.",
        "fact": "la web del CRM apunta a COTO y los contactos usan dominio coto.com.ar, asociado a retail de alimentos y consumo masivo",
    },
    "MASTELLONE HNOS SA": {
        "url": "https://www.afadhya.com.ar/socios-adherentes/mastellone-hnos-s-a/",
        "summary": "AFADHYA referencia a Mastellone Hnos. con productos lácteos La Serenísima como crema, dulce de leche y leche en polvo.",
        "fact": "Mastellone Hnos. está asociada a productos lácteos La Serenísima como crema, dulce de leche y leche en polvo",
    },
    "MONDELEZ INTERNATIONAL": {
        "url": "https://www.mondelezinternational.com/argentina/",
        "summary": "Mondelēz comunica presencia en 150 países y marcas como Cadbury, Milka, Oreo, belVita y Trident.",
        "fact": "Mondelēz comunica marcas como Cadbury, Milka, Oreo, belVita y Trident",
    },
    "Molino Cañuelas": {
        "url": "https://www.molinocanuelas.com/es",
        "summary": "Molino Cañuelas se presenta como empresa regional de alimentos integrada desde materias primas hasta consumidor final.",
        "fact": "Molino Cañuelas se presenta como empresa regional de alimentos integrada desde materias primas hasta consumidor final",
    },
    "Molinos Rio de la Plata": {
        "url": "https://www.molinos.com.ar/",
        "summary": "Molinos Río de la Plata comunica una cartera de productos y marcas de alimentos.",
        "fact": "Molinos Río de la Plata comunica una cartera de productos y marcas de alimentos",
    },
    "Molinos Tres Arroyos": {
        "url": "https://molinostresarroyos.com.ar/productos/",
        "summary": "Molinos Tres Arroyos comunica líneas de productos tradicionales y especialidades de pastas.",
        "fact": "Molinos Tres Arroyos comunica líneas tradicionales y especialidades de pastas",
    },
    "NIZA": {
        "url": "https://www.agd.com.ar/es/complejo-niza",
        "summary": "AGD informa que el Complejo Niza produce salsas, aderezos y productos de maní en Villa Mercedes.",
        "fact": "el Complejo Niza de AGD produce salsas, aderezos y productos de maní en Villa Mercedes",
    },
    "Nestle": {
        "url": "https://www.nestle.com.ar/marcas",
        "summary": "Nestlé Argentina comunica más de 200 productos en categorías como aguas, lácteos, café, alimentos para mascotas y chocolates.",
        "fact": "Nestlé Argentina comunica categorías como aguas, lácteos, café, alimentos para mascotas y chocolates",
    },
    "PALADINI": {
        "url": "https://www.paladini.com.ar/es/home/",
        "summary": "Paladini comunica productos y alimentos como embutidos, pastas, quesos y fiambres.",
        "fact": "Paladini comunica una gama de embutidos, pastas, quesos y fiambres",
    },
    "PONCIO RUBEN DARIO": {
        "url": "",
        "summary": "No se encontró web institucional confiable; se conserva la segmentación CRM como Alimentos en San Carlos Sud.",
        "fact": "figuran en el CRM dentro del rubro alimentos en San Carlos Sud",
    },
    "PRADAN S.A": {
        "url": "https://www.pradan.com.ar/espanol/quienesomos.html",
        "summary": "PRADAN se presenta como Productora Argentina de Alimentos Naturales, especializada en frutas, verduras y hortalizas frescas procesadas bajo cadena de frío.",
        "fact": "PRADAN procesa frutas, verduras y hortalizas frescas bajo cadena de frío",
    },
    "PURATOS": {
        "url": "https://www.puratos.com.ar/es",
        "summary": "Puratos se enfoca en productos e ingredientes para panaderos, pasteleros y chocolateros.",
        "fact": "Puratos desarrolla productos e ingredientes para panaderos, pasteleros y chocolateros",
    },
    "QUILMES": {
        "url": "https://www.quilmes.com.ar/",
        "summary": "Quilmes comunica su cerveza elaborada en Argentina con ingredientes locales.",
        "fact": "Quilmes comunica cerveza hecha en Argentina con ingredientes locales",
    },
    "ROTHEX S.A": {
        "url": "https://www.rothex.com.ar/",
        "summary": "Rothex se presenta como pyme familiar de Entre Ríos dedicada a alimentos, con foco actual en huevos frescos de mesa.",
        "fact": "Rothex se presenta como pyme familiar enfocada en la producción y comercialización de huevos frescos de mesa",
    },
    "ROTHEX S.A.": {
        "url": "https://www.rothex.com.ar/",
        "summary": "Rothex se presenta como pyme familiar de Entre Ríos dedicada a alimentos, con foco actual en huevos frescos de mesa.",
        "fact": "Rothex se presenta como pyme familiar enfocada en la producción y comercialización de huevos frescos de mesa",
    },
    "SEFRUT S.A": {
        "url": "https://sefrut.com/",
        "summary": "Sefrut comunica alimentos y jugos, semillas y frutas.",
        "fact": "Sefrut comunica alimentos y jugos, semillas y frutas",
    },
    "SUCESORES DE ALFREDO WILLINER S.A.": {
        "url": "https://www.savencia-fd.com.ar/grupo-savencia-fd-argentina/",
        "summary": "Savencia comunica la adquisición de Ilolay y plantas para lácteos como dulce de leche, crema, chocolatada, yogur y leches.",
        "fact": "la marca Ilolay está asociada a lácteos como dulce de leche, crema, yogur y leches",
    },
    "Sueño Verde": {
        "url": "https://www.s-verde.com.ar/es/home-2",
        "summary": "Sueño Verde comunica producción de verduras frescas desde 9 campos de Argentina y una línea de verduras cocidas al vacío.",
        "fact": "Sueño Verde comunica verduras frescas desde 9 campos de Argentina y una línea de verduras cocidas al vacío",
    },
}


EMAIL_RE = re.compile(r"^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$", re.IGNORECASE)
SUSPICIOUS_DOMAINS = {"gmal.com": "posible typo de gmail.com", "gmaol.com": "posible typo de gmail.com"}


def run_psql() -> str:
    sql = """
select
  c.id,
  c.name,
  c.segment,
  coalesce(c.city, ''),
  coalesce(c.province, ''),
  coalesce(c.notes, ''),
  coalesce(ct."fullName", ''),
  coalesce(ct.email, ''),
  coalesce(ct.title, ''),
  coalesce(ct.phone, ''),
  coalesce(ct.position, 0)
from "Company" c
left join "Contact" ct on ct."companyId" = c.id
where c.segment in ('Alimentos', 'Alimentos y bebidas')
order by c.name, ct.position, ct."fullName";
"""
    command = [
        "docker",
        "exec",
        "crm-hts-postgres",
        "psql",
        "-U",
        "crm_hts",
        "-d",
        "crm_hts",
        "-P",
        "pager=off",
        "-F",
        "\t",
        "-Atc",
        sql,
    ]
    return subprocess.check_output(command, text=True)


def load_companies() -> list[Company]:
    companies: OrderedDict[str, Company] = OrderedDict()
    for line in run_psql().splitlines():
        fields = line.split("\t")
        if len(fields) != 11:
            raise ValueError(f"Unexpected psql row with {len(fields)} fields: {line!r}")
        company_id, name, segment, city, province, notes, full_name, email, title, phone, position = fields
        company = companies.setdefault(
            company_id,
            Company(
                id=company_id,
                name=name.strip(),
                segment=segment.strip(),
                city=city.strip(),
                province=province.strip(),
                notes=notes.strip(),
            ),
        )
        if full_name.strip() or email.strip():
            company.contacts.append(
                Contact(
                    full_name=full_name.strip(),
                    email=email.strip(),
                    title=title.strip(),
                    phone=phone.strip(),
                    position=int(position or 0),
                )
            )
    return list(companies.values())


def extract_web_crm(notes: str) -> str:
    match = re.search(r"Web:\s*([^|]+)", notes)
    if not match:
        return ""
    value = match.group(1).strip()
    return "" if value == "-" else value


def clean_location(company: Company) -> str:
    parts = [part for part in [company.city, company.province] if part]
    return ", ".join(parts)


def split_emails(contacts: list[Contact]) -> tuple[list[str], list[str], list[dict[str, str]]]:
    valid: list[str] = []
    review: list[str] = []
    review_details: list[dict[str, str]] = []
    seen: set[str] = set()

    for contact in contacts:
        email = contact.email.strip().lower()
        if not email:
            continue
        reason = ""
        if email.startswith("."):
            reason = "empieza con punto"
        elif ".." in email:
            reason = "contiene puntos consecutivos"
        elif not EMAIL_RE.match(email):
            reason = "formato inválido"
        else:
            domain = email.rsplit("@", 1)[1]
            reason = SUSPICIOUS_DOMAINS.get(domain, "")

        if reason:
            if email not in review:
                review.append(email)
                review_details.append(
                    {
                        "contacto": contact.full_name,
                        "email": email,
                        "motivo": reason,
                    }
                )
            continue

        if email not in seen:
            seen.add(email)
            valid.append(email)

    return valid, review, review_details


def first_name(full_name: str) -> str:
    cleaned = re.sub(r"\s+", " ", full_name).strip()
    return cleaned.split(" ", 1)[0] if cleaned else "Hola"


def greeting(company: Company) -> str:
    if len(company.contacts) == 1:
        return f"{first_name(company.contacts[0].full_name)}, buen día."
    return "Estimados, buen día."


def contacts_text(contacts: list[Contact]) -> str:
    parts = []
    for contact in contacts:
        name = contact.full_name or "Sin nombre"
        title = f" ({contact.title})" if contact.title else ""
        email = f" <{contact.email}>" if contact.email else ""
        parts.append(f"{name}{title}{email}")
    return "; ".join(parts)


def draft_email(company: Company, fact: str) -> str:
    single_contact = len(company.contacts) == 1
    write = "Te escribo" if single_contact else "Les escribo"
    contact_source = (
        "Tomé tu contacto a partir de Expo Logisti-k"
        if single_contact
        else "Tomamos sus contactos a partir de Expo Logisti-k"
    )
    availability = (
        "Quedo atento a tu disponibilidad."
        if single_contact
        else "Quedo atento a su disponibilidad."
    )
    intro = (
        f"En el caso de {company.name}, vi que {fact}."
        if WEB_RESEARCH[company.name]["url"]
        else f"En el caso de {company.name}, tomé como referencia que {fact}."
    )

    return (
        f"{greeting(company)}\n\n"
        f"{write} desde HTS. {contact_source}, ya que estamos contactando empresas del sector alimentos y bebidas para conversar sobre mejoras en procesos de planta y logística interna.\n\n"
        f"{intro} En función de ese tipo de operación, desde HTS podemos acompañarlos con soluciones para optimizar procesos de planta y logística interna: estructuras modulares, carros, racks, estaciones de trabajo, automatización, visión artificial, robótica colaborativa y mejoras orientadas a orden, trazabilidad y eficiencia operativa.\n\n"
        "Nos gustaría coordinar una breve reunión presencial para conocer mejor su operación y evaluar si hay oportunidades concretas donde podamos aportar valor.\n\n"
        "Adjunto una breve presentación comercial de HTS como referencia.\n\n"
        f"{availability}"
    )


def build_rows(companies: list[Company]) -> tuple[list[dict[str, str]], list[dict[str, str]], list[str]]:
    rows: list[dict[str, str]] = []
    review_details: list[dict[str, str]] = []
    no_confirmed_web: list[str] = []

    for company in companies:
        research = WEB_RESEARCH.get(company.name)
        if not research:
            raise KeyError(f"Missing web research for company {company.name!r}")

        emails_to, emails_review, email_reviews = split_emails(company.contacts)
        for detail in email_reviews:
            detail["empresa"] = company.name
            review_details.append(detail)

        web_confirmed = research["url"]
        if not web_confirmed:
            no_confirmed_web.append(company.name)

        rows.append(
            {
                "empresa": company.name,
                "rubro": company.segment,
                "ubicacion": clean_location(company),
                "contactos": contacts_text(company.contacts),
                "emails_para": "; ".join(emails_to),
                "emails_revisar": "; ".join(emails_review),
                "web_crm": extract_web_crm(company.notes),
                "web_confirmada": web_confirmed,
                "resumen_web": research["summary"],
                "asunto": SUBJECT,
                "correo_redactado": draft_email(company, research["fact"]),
                "_contacts_count": str(len(company.contacts)),
            }
        )

    return rows, review_details, no_confirmed_web


def write_workbook(rows: list[dict[str, str]], review_details: list[dict[str, str]], no_confirmed_web: list[str]) -> None:
    EXPORT_PATH.parent.mkdir(parents=True, exist_ok=True)

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Outreach"

    headers = [
        "empresa",
        "rubro",
        "ubicacion",
        "contactos",
        "emails_para",
        "emails_revisar",
        "web_crm",
        "web_confirmada",
        "resumen_web",
        "asunto",
        "correo_redactado",
    ]
    worksheet.append(headers)
    for row in rows:
        worksheet.append([row[header] for header in headers])

    header_fill = PatternFill("solid", fgColor="1F4E78")
    header_font = Font(color="FFFFFF", bold=True)
    review_fill = PatternFill("solid", fgColor="FCE4D6")
    for cell in worksheet[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    widths = {
        "A": 30,
        "B": 18,
        "C": 26,
        "D": 52,
        "E": 54,
        "F": 38,
        "G": 38,
        "H": 52,
        "I": 64,
        "J": 36,
        "K": 95,
    }
    for col, width in widths.items():
        worksheet.column_dimensions[col].width = width

    for row in worksheet.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)
        if row[5].value:
            row[5].fill = review_fill
        if not row[7].value:
            row[7].fill = review_fill

    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = worksheet.dimensions
    worksheet.sheet_view.showGridLines = False

    control = workbook.create_sheet("Control")
    control.sheet_view.showGridLines = False
    control.append(["Métrica", "Valor"])
    metrics = [
        ("total_filtrado", len(rows)),
        ("total_exportado", len(rows)),
        ("empresas_sin_web_confirmada", len(no_confirmed_web)),
        ("emails_a_revisar", len(review_details)),
        ("criterio_segmento", "segment in ('Alimentos', 'Alimentos y bebidas') sobre base crm_hts principal"),
        ("asunto_sugerido", SUBJECT),
    ]
    for metric in metrics:
        control.append(list(metric))

    start = len(metrics) + 4
    control.cell(start, 1, "Empresas sin web confirmada")
    control.cell(start, 1).font = Font(bold=True)
    for index, company_name in enumerate(no_confirmed_web, start=start + 1):
        control.cell(index, 1, company_name)

    start_review = start + max(len(no_confirmed_web), 1) + 3
    control.cell(start_review, 1, "Emails a revisar")
    control.cell(start_review, 1).font = Font(bold=True)
    review_headers = ["empresa", "contacto", "email", "motivo"]
    for col_index, header in enumerate(review_headers, 1):
        cell = control.cell(start_review + 1, col_index, header)
        cell.fill = header_fill
        cell.font = header_font
    for row_index, detail in enumerate(review_details, start_review + 2):
        for col_index, header in enumerate(review_headers, 1):
            control.cell(row_index, col_index, detail.get(header, ""))

    control.column_dimensions["A"].width = 34
    control.column_dimensions["B"].width = 70
    control.column_dimensions["C"].width = 42
    control.column_dimensions["D"].width = 28
    for row in control.iter_rows():
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)
    for cell in control[1]:
        cell.fill = header_fill
        cell.font = header_font

    workbook.save(EXPORT_PATH)


def validate_export(rows: list[dict[str, str]]) -> None:
    workbook = load_workbook(EXPORT_PATH)
    worksheet = workbook["Outreach"]
    if worksheet.max_row != 44:
        raise AssertionError(f"Expected 43 data rows, found {worksheet.max_row - 1}")
    headers = [cell.value for cell in worksheet[1]]
    if headers != [
        "empresa",
        "rubro",
        "ubicacion",
        "contactos",
        "emails_para",
        "emails_revisar",
        "web_crm",
        "web_confirmada",
        "resumen_web",
        "asunto",
        "correo_redactado",
    ]:
        raise AssertionError("Unexpected Outreach headers")

    placeholder_patterns = ("[empresa]", "[nombre]", "[contacto]", "{{", "}}")
    body_by_company = {row["empresa"]: row["correo_redactado"] for row in rows}
    contact_count_by_company = {row["empresa"]: int(row["_contacts_count"]) for row in rows}
    for company_name, body in body_by_company.items():
        if not body.strip():
            raise AssertionError(f"Missing email body for {company_name}")
        for marker in [
            "HTS",
            "Expo Logisti-k",
            "estructuras modulares",
            "carros",
            "racks",
            "estaciones de trabajo",
            "automatización",
            "visión artificial",
            "robótica colaborativa",
            "Nos gustaría coordinar una breve reunión presencial",
            "presentación comercial de HTS",
            "Quedo atento",
        ]:
            if marker not in body:
                raise AssertionError(f"Missing {marker!r} in email for {company_name}")
        if any(pattern in body for pattern in placeholder_patterns):
            raise AssertionError(f"Placeholder found in email for {company_name}")
        fact = WEB_RESEARCH[company_name]["fact"]
        if fact not in body:
            raise AssertionError(f"Personalized fact missing in email for {company_name}")
        if contact_count_by_company[company_name] > 1 and not body.startswith("Estimados, buen día."):
            raise AssertionError(f"Expected plural greeting for {company_name}")
        if contact_count_by_company[company_name] == 1 and "Estimados, buen día." in body:
            raise AssertionError(f"Expected single-contact greeting for {company_name}")


def main() -> None:
    companies = load_companies()
    rows, review_details, no_confirmed_web = build_rows(companies)
    write_workbook(rows, review_details, no_confirmed_web)
    validate_export(rows)
    print(f"Exported {len(rows)} companies to {EXPORT_PATH}")
    print(f"Companies without confirmed web: {len(no_confirmed_web)}")
    print(f"Emails to review: {len(review_details)}")


if __name__ == "__main__":
    main()
