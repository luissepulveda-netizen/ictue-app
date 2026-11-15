// Acceso único por el Portal ICTUE: perfiles comunes a todas las aplicaciones.

export const PORTAL_URL = 'https://portal-ictue.vercel.app'

export type RolIctue = 'superusuario' | 'administrador' | 'visualizador' | 'responsable' | 'servidor'

export const NOMBRE_ROL: Record<RolIctue, string> = {
  superusuario: 'Superusuario',
  administrador: 'Administrador',
  visualizador: 'Administrador-Visualizador',
  responsable: 'Responsable de Servicio',
  servidor: 'Servidor',
}
