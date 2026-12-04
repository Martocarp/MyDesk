import { useEffect, useState } from 'react'

export default function usePaymentMethods() {
  const [rows, setRows] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    window.mydesk.listPaymentMethods().then(result => {
      if (current) {
        setRows(result)
        setLoadError(false)
      }
    }).catch(() => {
      if (current) setLoadError(true)
    })
    return () => { current = false }
  }, [version])

  return { rows, loadError, reload: () => setVersion(previous => previous + 1) }
}
