import { useRef, useState } from 'react'

function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [photo, setPhoto] = useState('')
  const [error, setError] = useState('')

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      if (videoRef.current) videoRef.current.srcObject = stream
      setError('')
    } catch {
      setError('Нет доступа к камере')
    }
  }

  function takePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    setPhoto(canvas.toDataURL('image/jpeg', 0.8))
  }

  return (
    <main>
      <h1>Oki Find</h1>
      <video ref={videoRef} autoPlay playsInline muted width="320" />
      <div>
        <button onClick={startCamera}>Включить камеру</button>
        <button onClick={takePhoto}>Сделать снимок</button>
      </div>
      {error && <p>{error}</p>}
      {photo && <img src={photo} alt="Снимок" width="320" />}
    </main>
  )
}

export default App