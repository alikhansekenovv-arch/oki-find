import { useRef, useState } from 'react'

type Result = {
  correct: boolean
  object: string
  feedback: string
}

const tasks = [
  'Find something you can drink from',
  'Find something that opens a door',
  'Find something you can read',
  'Find something softer than your phone',
  'Find something that uses electricity',
]

function speak(text: string) {
  speechSynthesis.cancel()
  const phrase = new SpeechSynthesisUtterance(text)
  phrase.lang = 'en-US'
  phrase.rate = 0.9
  speechSynthesis.speak(phrase)
}

function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [photo, setPhoto] = useState('')
  const [error, setError] = useState('')
  const [current, setCurrent] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)

  function nextTask() {
    const next = (current + 1) % tasks.length
    setCurrent(next)
    setPhoto('')
    setResult(null)
    setError('')
    speak(tasks[next])
  }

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

  async function checkPhoto(image: string) {
    setLoading(true)
    setResult(null)
    setError('')
    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: tasks[current], image }),
      })
      if (!response.ok) throw new Error('Server error')
      const data: Result = await response.json()
      setResult(data)
      speak(data.feedback)
    } catch {
      setError('Не получилось проверить, попробуй ещё раз')
    } finally {
      setLoading(false)
    }
  }

  function takePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth) {
      setError('Сначала включи камеру')
      return
    }
    const scale = Math.min(1, 640 / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth * scale
    canvas.height = video.videoHeight * scale
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    const image = canvas.toDataURL('image/jpeg', 0.8)
    setPhoto(image)
    checkPhoto(image)
  }

  return (
    <main>
      <h1>Oki Find</h1>

      <p>Задание {current + 1} из {tasks.length}</p>
      <h2>{tasks[current]}</h2>
      <button onClick={() => speak(tasks[current])}>Послушать</button>
      <button onClick={nextTask} disabled={loading}>Следующее</button>

      <div>
        <video ref={videoRef} autoPlay playsInline muted width="320" />
      </div>
      <button onClick={startCamera}>Включить камеру</button>
      <button onClick={takePhoto} disabled={loading}>Проверить</button>

      {loading && <p>Смотрю...</p>}
      {error && <p>{error}</p>}
      {result && (
        <p>
          {result.correct ? '✅' : '❌'} <b>{result.object}</b>: {result.feedback}
        </p>
      )}
      {photo && <img src={photo} alt="Снимок" width="320" />}
    </main>
  )
}

export default App