import { supabase } from '../supabaseClient'

// Auditoría unificada de la Administración ICTUE (migración 37 de Ingreso Seminario):
// cada consulta queda registrada con aplicacion = 'conteo'. Los conteos ingresados,
// corregidos o borrados los registra la propia base de datos.

const usarFixture = import.meta.env.VITE_USE_FIXTURE === 'true'

/** Registra una consulta, acceso o descarga. Nunca interrumpe a quien usa la aplicación. */
export function registrar(accion: string, descripcion: string) {
  if (usarFixture || import.meta.env.VITE_PUBLIC_HOME === 'true') return
  supabase
    .rpc('registrar_evento_ictue', { p_aplicacion: 'conteo', p_accion: accion, p_descripcion: descripcion })
    .then(
      () => {},
      () => {},
    )
}
