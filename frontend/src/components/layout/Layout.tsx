import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import TopBar from './TopBar'

export default function Layout() {
  return (
    <div className="flex h-screen overflow-hidden bg-white">
      <Sidebar />
      <div className="flex flex-col flex-1 overflow-hidden min-w-0">
        <TopBar />
        <main className="flex-1 overflow-y-auto px-4 lg:px-8 py-7 pl-16 lg:pl-8 bg-gray-50/60">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
