import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const usarFixture = import.meta.env.VITE_USE_FIXTURE === 'true'
const esVistaPublica = import.meta.env.VITE_PUBLIC_HOME === 'true'

async function elegirRaiz() {
  if (usarFixture) return (await import('./dev/PreviewApp.tsx')).default
  if (esVistaPublica) return (await import('./public/PublicHomeApp.tsx')).default
  return App
}

async function render() {
  const Root = await elegirRaiz()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  )
}

render()
