// SOLO PARA DESARROLLO: monta las páginas con datos fixture y sin login,
// para revisar visualmente el diseño antes de tener Supabase desplegado.
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from '../components/Layout'
import Dashboard from '../pages/Dashboard'
import Ingreso from '../pages/Ingreso'
import Explorar from '../pages/Explorar'
import { FixtureDataProvider } from './FixtureDataProvider'
import { AuthProvider } from '../context/AuthContext'

export default function PreviewApp() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <FixtureDataProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="ingresar" element={<Ingreso />} />
              <Route path="explorar" element={<Explorar />} />
            </Route>
          </Routes>
        </FixtureDataProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
