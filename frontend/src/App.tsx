import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import Layout from './components/Layout'
import SoloPortal from './components/SoloPortal'
import Dashboard from './pages/Dashboard'
import Ingreso from './pages/Ingreso'
import Explorar from './pages/Explorar'
import { Cargando } from './components/EstadoCarga'

function RutasPrivadas() {
  const { session, cargando, perfil } = useAuth()

  // Acceso único: sin sesión del Portal ICTUE no se entra (no hay login propio)
  if (cargando) return <Cargando mensaje="Verificando sesión…" />
  if (!session) return <SoloPortal />
  if (!perfil) return <SoloPortal sinPerfil />

  const puedeIngresar = perfil.permisos.ingresar
  const puedeExplorar = perfil.permisos.explorar

  return (
    <DataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="ingresar" element={puedeIngresar ? <Ingreso /> : <Navigate to="/" replace />} />
          <Route path="explorar" element={puedeExplorar ? <Explorar /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DataProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RutasPrivadas />
      </AuthProvider>
    </BrowserRouter>
  )
}
