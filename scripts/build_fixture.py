"""
Genera fixtures estáticos (JSON) a partir de data/seed.json para poder previsualizar
el frontend SIN un backend Supabase real (modo VITE_USE_FIXTURE=true).
No se usa en producción.
"""
import json
import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
SEED = BASE / "data" / "seed.json"
OUT_DIR = BASE / "frontend" / "public"

AREAS = [
    {"nombre": "REUNION", "color": "#4f46e5", "orden": 1, "es_principal": True},
    {"nombre": "UNT Kids", "color": "#f59e0b", "orden": 2, "es_principal": False},
    {"nombre": "UNT Teens", "color": "#ec4899", "orden": 3, "es_principal": False},
    {"nombre": "UNT Jóvenes", "color": "#8b5cf6", "orden": 4, "es_principal": False},
    {"nombre": "UNT Plus", "color": "#a855f7", "orden": 5, "es_principal": False},
    {"nombre": "Mujeres", "color": "#e11d48", "orden": 6, "es_principal": False},
    {"nombre": "Hombres", "color": "#0ea5e9", "orden": 7, "es_principal": False},
    {"nombre": "Urbano & Influencers", "color": "#14b8a6", "orden": 8, "es_principal": False},
    {"nombre": "Vigilia", "color": "#334155", "orden": 9, "es_principal": False},
    {"nombre": "Kairos", "color": "#65a30d", "orden": 10, "es_principal": False},
]
for a in AREAS:
    a["id"] = a["nombre"]
    a["activo"] = True

AREA_BY_NOMBRE = {a["nombre"]: a for a in AREAS}


def main():
    reuniones = json.loads(SEED.read_text(encoding="utf-8"))
    filas = []
    for r in reuniones:
        fecha = datetime.date.fromisoformat(r["fecha"])
        iso = fecha.isocalendar()
        reunion_id = f"{r['fecha']}T{r['hora']}#{r['seccion']}"
        for a in r["areas"]:
            area = AREA_BY_NOMBRE.get(a["area"])
            if not area:
                continue
            filas.append({
                "asistencia_id": f"{reunion_id}-{area['id']}",
                "reunion_id": reunion_id,
                "fecha": r["fecha"],
                "dia_semana_num": fecha.isoweekday(),
                "anio": fecha.year,
                "mes": fecha.month,
                "semana_iso": iso[1],
                "hora": r["hora"],
                "seccion": r["seccion"],
                "expositor": r["expositor"],
                "reunion_observaciones": r["observaciones"],
                "area_id": area["id"],
                "area_nombre": area["nombre"],
                "area_color": area["color"],
                "area_orden": area["orden"],
                "es_principal": area["es_principal"],
                "cantidad": a["cantidad"],
                "asistencia_observaciones": a["observaciones"],
                "updated_at": datetime.datetime.now().isoformat(),
            })

    OUT_DIR.mkdir(exist_ok=True)
    (OUT_DIR / "fixture-filas.json").write_text(json.dumps(filas, ensure_ascii=False), encoding="utf-8")
    (OUT_DIR / "fixture-areas.json").write_text(json.dumps(AREAS, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Filas: {len(filas)} -> {OUT_DIR / 'fixture-filas.json'}")
    print(f"Areas: {len(AREAS)} -> {OUT_DIR / 'fixture-areas.json'}")


if __name__ == "__main__":
    main()
