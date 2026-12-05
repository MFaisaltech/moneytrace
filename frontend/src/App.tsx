import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { WalletProvider } from './context/WalletContext'
import { DataProvider } from './context/DataContext'
import Layout from './components/Layout'
import Landing from './pages/Landing'
import Dashboard from './pages/Dashboard'
import Explorer from './pages/Explorer'
import CampaignDetail from './pages/CampaignDetail'
import Create from './pages/Create'
import Reviewer from './pages/Reviewer'
import Activity from './pages/Activity'

export default function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<Landing />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/campaigns" element={<Explorer />} />
                <Route path="/campaigns/:id" element={<CampaignDetail />} />
                <Route path="/create" element={<Create />} />
                <Route path="/reviewer" element={<Reviewer />} />
                <Route path="/activity" element={<Activity />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </WalletProvider>
    </ToastProvider>
  )
}
