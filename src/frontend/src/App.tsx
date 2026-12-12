// [CodeFlow · frontend Studio]
// Component gốc của frontend Studio: gắn bộ định tuyến (router) vào ứng dụng.

import { RouterProvider } from 'react-router'
import { router } from './app/router'

export default function App() {
  return <RouterProvider router={router} />
}
