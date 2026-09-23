import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Ingreso from './pages/Ingreso'
import Explorar from './pages/Explorar'
import { Cargando } from './components/EstadoCarga'

function RutasPrivadas() {
  const { session, cargando } = useAuth()

  if (cargando) return <Cargando mensaje="Verificando sesión…" />
  if (!session) return <Login />

  return (
    <DataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="ingresar" element={<Ingreso />} />
          <Route path="explorar" element={<Explorar />} />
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
