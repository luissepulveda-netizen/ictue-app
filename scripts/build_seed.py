"""
Convierte las planillas históricas de asistencia ICTUE en un JSON normalizado
listo para insertar en Supabase (tablas reuniones + asistencia).

Fuentes usadas (las únicas con las 10 columnas completas y consistentes):
  - Conteo_Consolidado_2023-2026-08.xlsx -> hoja "Consolidado 2023-2025"
  - Conteo ICTUE 2026-01.xlsx            -> hojas mensuales "202601".."202608"

Se descartan a propósito: hojas mensuales sueltas de 2025 (les falta la
columna Año y todo queda corrido una posición), hojas de "Servidores"
(turnos de voluntarios, no es asistencia), KPIs y consolidados de
coordinadores/servidores (otro dominio).

Salida: data/seed.json con la forma:
[
  {"fecha": "2023-08-06", "hora": "09:00:00", "seccion": 1,
   "expositor": "Jorge Bravo", "observaciones": null,
   "areas": [{"area": "Culto", "cantidad": 1017, "observaciones": null}]}
]
"""
import json
import datetime
from pathlib import Path
import openpyxl

BASE = Path(__file__).resolve().parent.parent
FILE_HIST = BASE / "Conteo_Consolidado_2023-2026-08.xlsx"
FILE_2026 = BASE / "Conteo ICTUE 2026-01.xlsx"
OUT = BASE / "data" / "seed.json"

# Normalización de nombres de área (ver ARQUITECTURA / auditoría de datos)
AREA_MAP = {
    "Culto": "REUNION",  # renombrada en el catálogo (área principal) — ver LOOK_AND_FEEL/pedido del usuario
    "UNT Kids": "UNT Kids",
    "Kids": "UNT Kids",
    "UNT Teens": "UNT Teens",
    "UNT Jóvenes": "UNT Jóvenes",
    "UNT JOV": "UNT Jóvenes",
    "UNT": "UNT Jóvenes",
    "UNT Plus": "UNT Plus",
    "Mujeres": "Mujeres",
    "Hombres": "Hombres",
    "Urbano & Influencers": "Urbano & Influencers",
    "Vigilia": "Vigilia",
    "Kairos": "Kairos",
}

# Correcciones puntuales de errores de tipeo detectados en la auditoría:
# (fecha original, hora, sección) -> fecha corregida
# Congreso Gracia nov-2024: la fila "SAB" quedó con la fecha del "VIE".
FECHA_FIX = {
    (datetime.date(2024, 11, 22), datetime.time(11, 30), 1, "SAB"): datetime.date(2024, 11, 23),
    (datetime.date(2024, 11, 22), datetime.time(17, 30), 2, "SAB"): datetime.date(2024, 11, 23),
    (datetime.date(2024, 11, 22), datetime.time(19, 30), 3, "SAB"): datetime.date(2024, 11, 23),
    # Vigilia sep-2026: todas las vigilias históricas quedan registradas con fecha de
    # viernes (aunque la sesión de madrugada sea técnicamente sábado); esta quedó con
    # la fecha del jueves por error de tipeo (Día="VIE" lo confirma).
    (datetime.date(2026, 9, 3), datetime.time(19, 30), 1, "VIE"): datetime.date(2026, 9, 4),
    (datetime.date(2026, 9, 3), datetime.time(2, 30), 2, "VIE"): datetime.date(2026, 9, 4),
}

# Fila con año mal tipeado en la fuente: Año=2024/Diciembre pero Fecha=2026-12-31
# (Día="MAR" confirma que es el 31-dic-2024, que cae martes; 2026-12-31 no).
DATETIME_FIX = {
    (datetime.date(2026, 12, 31), datetime.time(22, 0), 1, "MAR"): datetime.date(2024, 12, 31),
}

# Filas cuyo "Tipo" quedó mal registrado (era la fila del Culto principal,
# pero se guardó como "UNT Kids" reutilizando esa fila en vez de crear la del Culto).
TIPO_FIX = {
    (datetime.date(2025, 4, 1), datetime.time(19, 30), 1, "Pablo Medina"): "Culto",
    (datetime.date(2025, 4, 15), datetime.time(19, 30), 1, "Miguel Arrazola"): "Culto",
}

# El campo "Expositor" a veces quedó con el nombre del área/evento en vez de una
# persona (ej. "Vigilia", "Ungimiento con aceite"). Esas filas quedan sin expositor.
EXPOSITOR_NO_ES_PERSONA = {
    "Aniversario ICTUE", "Fiesta de la Luz", "Gracias", "Hombres", "Kids", "MAS",
    "Mujeres", "UNT", "UNT Jóvenes", "UNT Kids", "UNT Plus", "Vigilia",
    "Ungimiento con Aceite", "Ungimiento con aceite", "AVIVA TU OBRA - Ungimiento con aceite",
}

# Mismo expositor escrito de formas distintas (tilde/typo) en la fuente.
EXPOSITOR_CANONICO = {
    "German Ponce": "Germán Ponce",
    "Robero Sánchez": "Roberto Sánchez",
    "Roger Cunnigham": "Roger Cunningham",
    "Victor Hugo": "Víctor Hugo",
    "Thiago Brunet": "Tiago Brunet",
}


def norm_expositor(expositor):
    if not expositor:
        return None
    e = str(expositor).strip()
    if not e or e in EXPOSITOR_NO_ES_PERSONA:
        return None
    return EXPOSITOR_CANONICO.get(e, e)


def norm_seccion(v):
    if v is None:
        return 1
    return int(v)


def norm_area(tipo):
    if tipo is None:
        return None
    tipo = str(tipo).strip()
    return AREA_MAP.get(tipo, tipo)


def read_sheet(ws, has_anio_col):
    """Devuelve filas crudas (fecha, dia, hora, seccion, tipo, expositor, cantidad, obs)."""
    offset = 0 if has_anio_col else -1
    rows = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        fecha = row[2 + offset]
        tipo = row[3 + offset]
        dia = row[4 + offset]
        hora = row[5 + offset]
        seccion = row[6 + offset]
        expositor = row[7 + offset]
        cantidad = row[8 + offset]
        obs = row[9 + offset]
        if fecha is None or tipo is None:
            continue
        if not isinstance(fecha, datetime.datetime):
            continue
        if isinstance(hora, datetime.datetime):
            hora = hora.time()
        if not isinstance(hora, datetime.time):
            continue
        rows.append((fecha.date(), dia, hora, norm_seccion(seccion), tipo, expositor, cantidad, obs))
    return rows


def main():
    wb_hist = openpyxl.load_workbook(FILE_HIST, data_only=True)
    wb_2026 = openpyxl.load_workbook(FILE_2026, data_only=True)

    raw = []
    raw += read_sheet(wb_hist["Consolidado 2023-2025"], has_anio_col=True)
    for name in ["202601", "202602", "202603", "202604", "202605", "202606", "202607", "202608", "202609"]:
        raw += read_sheet(wb_2026[name], has_anio_col=True)

    # reunion_key -> {fecha, hora, seccion, expositor, observaciones, areas: {area: {cantidad, obs}}}
    reuniones = {}
    skipped_sin_area = 0

    for fecha, dia, hora, seccion, tipo, expositor, cantidad, obs in raw:
        fix_key = (fecha, hora, seccion, dia)
        if fix_key in FECHA_FIX:
            fecha = FECHA_FIX[fix_key]
        if fix_key in DATETIME_FIX:
            fecha = DATETIME_FIX[fix_key]

        tipo_fix_key = (fecha, hora, seccion, expositor)
        if tipo_fix_key in TIPO_FIX:
            tipo = TIPO_FIX[tipo_fix_key]

        expositor = norm_expositor(expositor)

        area = norm_area(tipo)
        if area is None:
            skipped_sin_area += 1
            continue

        rkey = (fecha, hora, seccion)
        r = reuniones.setdefault(rkey, {
            "fecha": fecha,
            "hora": hora,
            "seccion": seccion,
            "expositor": None,
            "observaciones": None,
            "areas": {},
        })

        # El expositor/observaciones de la reunión se toman de la fila "Culto"
        # cuando existe; si no, del primer valor no vacío que aparezca.
        if area == "REUNION" or r["expositor"] is None:
            if expositor:
                r["expositor"] = str(expositor).strip()
        if area == "REUNION" or r["observaciones"] is None:
            if obs and str(obs).strip() and str(obs).strip() != area:
                r["observaciones"] = str(obs).strip()

        area_obs = None
        if obs and str(obs).strip() and str(obs).strip() != area:
            area_obs = str(obs).strip()

        cantidad_val = None if cantidad is None else int(cantidad)

        if area in r["areas"]:
            # Duplicado exacto (mismo reunion+area): se conserva el de mayor cantidad
            prev = r["areas"][area]["cantidad"]
            if cantidad_val is not None and (prev is None or cantidad_val > prev):
                r["areas"][area] = {"cantidad": cantidad_val, "observaciones": area_obs}
        else:
            r["areas"][area] = {"cantidad": cantidad_val, "observaciones": area_obs}

    salida = []
    for (fecha, hora, seccion), r in sorted(reuniones.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        salida.append({
            "fecha": fecha.isoformat(),
            "hora": hora.strftime("%H:%M:%S"),
            "seccion": seccion,
            "expositor": r["expositor"],
            "observaciones": r["observaciones"],
            "areas": [
                {"area": area, "cantidad": v["cantidad"], "observaciones": v["observaciones"]}
                for area, v in r["areas"].items()
            ],
        })

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(salida, ensure_ascii=False, indent=2), encoding="utf-8")

    total_asistencia = sum(len(r["areas"]) for r in salida)
    print(f"Reuniones: {len(salida)}")
    print(f"Filas de asistencia: {total_asistencia}")
    print(f"Filas descartadas (sin área reconocible): {skipped_sin_area}")
    print(f"Rango de fechas: {salida[0]['fecha']} .. {salida[-1]['fecha']}")
    print(f"Escrito en: {OUT}")


if __name__ == "__main__":
    main()
