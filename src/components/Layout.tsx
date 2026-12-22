import { Bird, CalendarDays, Database, Egg, FlaskConical, Home, Sprout, Wheat } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import CalendarSync from '@/features/calendar/CalendarSync'

const active = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/gallinas', label: 'Gallinas', icon: Bird },
  { to: '/huevos', label: 'Huevos', icon: Egg },
  { to: '/pienso', label: 'Pienso', icon: Wheat },
  { to: '/analisis', label: 'Análisis', icon: FlaskConical },
  { to: '/cama', label: 'Cama', icon: Sprout },
  { to: '/calendario', label: 'Calendario', short: 'Agenda', icon: CalendarDays },
]
export default function Layout() {
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-60 shrink-0 flex-col gap-1 bg-forest-900 p-4 text-cream-100 md:flex">
        <h1 className="mb-4 text-lg font-semibold tracking-tight">Chicken Farm Manager</h1>
        {active.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to} to={to} end={end}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-olive-700 text-cream-50' : 'hover:bg-forest-700'}`}
          >
            <Icon size={18} aria-hidden /> {label}
          </NavLink>
        ))}
        <NavLink
          to="/copia"
          className={({ isActive }) => `mt-auto flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-olive-700 text-cream-50' : 'hover:bg-forest-700'}`}
        >
          <Database size={18} aria-hidden /> Copia de seguridad
        </NavLink>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-cream-200 bg-cream-50 px-4 py-3 md:hidden">
          <span className="font-semibold text-forest-700">Chicken Farm Manager</span>
          <NavLink to="/copia" aria-label="Copia de seguridad" className="p-1 text-forest-700"><Database size={20} /></NavLink>
        </header>
        <main className="flex-1 p-4 pb-24 sm:p-6 md:pb-6">
          <CalendarSync />
          <Outlet />
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-7 border-t border-cream-200 bg-cream-50 md:hidden" aria-label="Navegación principal">
          {active.map(({ to, label, short, icon: Icon, end }) => (
            <NavLink
              key={to} to={to} end={end}
              className={({ isActive }) => `flex flex-col items-center gap-1 py-2 text-[10px] tracking-tight ${isActive ? 'text-olive-700 font-semibold' : 'text-earth-700'}`}
            >
              <Icon size={20} aria-hidden /> <span aria-label={label}>{short ?? label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
