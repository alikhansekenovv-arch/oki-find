import { useEffect, useRef, useState } from 'react'

type Screen = 'start' | 'play' | 'finish'

type Result = {
  correct: boolean
  object: string
  feedback: string
}

type Rival = {
  name: string
  score: number
  seconds: number
}

const tasks = [
  'Find something you can drink from',
  'Find something that opens a door',
  'Find something you can read',
  'Find something softer than your phone',
  'Find something that uses electricity',
]

// Если открыли ссылку-вызов, в адресе есть ?c=код_игры
const rivalId = new URLSearchParams(window.location.search).get('c')

function speak(text: string) {
  speechSynthesis.cancel()
  const phrase = new SpeechSynthesisUtterance(text)
  phrase.lang = 'en-US'
  phrase.rate = 0.9
  speechSynthesis.speak(phrase)
}

function formatTime(total: number) {
  const minutes = Math.floor(total / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

async function sendJson(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Server error')
  return response.json()
}

function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const [screen, setScreen] = useState<Screen>('start')
  const [current, setCurrent] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [score, setScore] = useState(0)
  const [words, setWords] = useState<string[]>([])
  const [photo, setPhoto] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [rival, setRival] = useState<Rival | null>(null)
  const [gameId, setGameId] = useState('')
  const [name, setName] = useState('')
  const [link, setLink] = useState('')

  // Таймер стоит, пока ИИ думает и пока показан верный ответ
  const timerOn = screen === 'play' && !loading && !result?.correct

  useEffect(() => {
    if (!timerOn) return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [timerOn])

  // Когда открылся экран игры, показываем на нём камеру
  useEffect(() => {
    if (screen === 'play' && videoRef.current) {
      videoRef.current.srcObject = streamRef.current
    }
  }, [screen])

  // Загружаем результат того, кто бросил вызов
  useEffect(() => {
    if (!rivalId) return
    fetch(`/api/games/${encodeURIComponent(rivalId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Rival | null) => setRival(data))
      .catch(() => setRival(null))
  }, [])

  async function startGame() {
    setError('')
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
    } catch {
      setError('Нет доступа к камере. Разреши его в настройках браузера.')
      return
    }
    setCurrent(0)
    setSeconds(0)
    setScore(0)
    setWords([])
    setPhoto('')
    setResult(null)
    setGameId('')
    setLink('')
    setScreen('play')
    speak(tasks[0])
  }

  async function finishGame(finalScore: number) {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    speechSynthesis.cancel()
    setScreen('finish')
    try {
      const data = await sendJson('/api/games', 'POST', {
        score: finalScore,
        seconds,
        parent_id: rival ? rivalId : null,
      })
      setGameId(data.id)
    } catch {
      setError('Результат не сохранился, вызов отправить не получится')
    }
  }

  function goNext(newScore: number) {
    setScore(newScore)
    setPhoto('')
    setResult(null)
    setError('')
    if (current === tasks.length - 1) {
      finishGame(newScore)
      return
    }
    setCurrent(current + 1)
    speak(tasks[current + 1])
  }

  function retry() {
    setPhoto('')
    setResult(null)
    setError('')
  }

  async function checkPhoto(image: string) {
    setLoading(true)
    setError('')
    try {
      const data: Result = await sendJson('/api/check', 'POST', {
        task: tasks[current],
        image,
        used: words,
      })
      setResult(data)
      if (data.correct) setWords((list) => [...list, data.object])
      speak(data.feedback)
    } catch {
      setPhoto('')
      setError('Не получилось проверить, попробуй ещё раз')
    } finally {
      setLoading(false)
    }
  }

  function takePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const scale = Math.min(1, 640 / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth * scale
    canvas.height = video.videoHeight * scale
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    const image = canvas.toDataURL('image/jpeg', 0.8)
    setPhoto(image)
    checkPhoto(image)
  }

  async function challengeFriend() {
    setError('')
    try {
      await sendJson(`/api/games/${gameId}`, 'PATCH', { name: name.trim() })
    } catch {
      setError('Не получилось создать ссылку, попробуй ещё раз')
      return
    }
    const url = `${window.location.origin}/?c=${gameId}`
    setLink(url)
    const text = `Я нашёл ${score} из ${tasks.length} за ${formatTime(seconds)}. Обгонишь?`
    try {
      if (navigator.share) await navigator.share({ text, url })
      else await navigator.clipboard.writeText(`${text} ${url}`)
    } catch {
      // Меню закрыли или копировать нельзя: ссылка всё равно видна на экране
    }
  }

  if (screen === 'start') {
    return (
      <main className="center">
        <h1>Oki Find</h1>
        {rival && (
          <div className="result good">
            <b>{rival.name || 'Друг'} бросает тебе вызов</b>
            <p>{rival.score} из {tasks.length} за {formatTime(rival.seconds)}. Обгонишь?</p>
          </div>
        )}
        <p>Слушай задание на английском, ищи предмет вокруг себя и покажи его камере.</p>
        <button className="primary" onClick={startGame}>
          {rival ? 'Принять вызов' : 'Начать'}
        </button>
        <p className="note">Снимок отправляется в ИИ Google. Не снимай лица и документы.</p>
        {error && <p className="error">{error}</p>}
      </main>
    )
  }

  if (screen === 'finish') {
    const won =
      rival !== null &&
      score > 0 &&
      (score > rival.score || (score === rival.score && seconds < rival.seconds))

    return (
      <main className="center">
        <h1>{score} из {tasks.length}</h1>
        <p>Твоё время: <b>{formatTime(seconds)}</b></p>

        {rival && (
          <div className={won ? 'result good' : 'result bad'}>
            <b>{won ? 'Вызов выигран!' : 'Пока не обогнал'}</b>
            <p>
              {rival.name || 'Друг'}: {rival.score} из {tasks.length} за {formatTime(rival.seconds)}
            </p>
          </div>
        )}

        {words.length > 0 && (
          <>
            <p>Твои слова:</p>
            <div className="words">
              {words.map((word, index) => (
                <button key={index} onClick={() => speak(word)}>🔊 {word}</button>
              ))}
            </div>
          </>
        )}

        {score === 0 && <p>Найди хотя бы один предмет, чтобы бросить вызов другу.</p>}
        {gameId && score > 0 && (
          <>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Твоё имя"
              maxLength={30}
            />
            <button className="primary" onClick={challengeFriend} disabled={!name.trim()}>
              Бросить вызов другу
            </button>
          </>
        )}
        {link && <p className="link">{link}</p>}

        <button onClick={startGame}>Сыграть ещё</button>
        {error && <p className="error">{error}</p>}
      </main>
    )
  }

  return (
    <main>
      <div className="top">
        <span>{current + 1} / {tasks.length}</span>
        <span>{formatTime(seconds)}</span>
      </div>

      <h2>{tasks[current]}</h2>
      <button onClick={() => speak(tasks[current])}>🔊 Ещё раз</button>

      <div className="camera">
        <video ref={videoRef} autoPlay playsInline muted />
        {photo && <img src={photo} alt="Твой снимок" />}
      </div>

      {error && <p className="error">{error}</p>}

      {result && (
        <div className={result.correct ? 'result good' : 'result bad'}>
          <b>{result.object}</b>
          <p>{result.feedback}</p>
        </div>
      )}

      {result?.correct && (
        <button className="primary" onClick={() => goNext(score + 1)}>Дальше</button>
      )}

      {result && !result.correct && (
        <>
          <button className="primary" onClick={retry}>Попробовать ещё</button>
          <button onClick={() => goNext(score)}>Пропустить</button>
          <button onClick={() => goNext(score + 1)}>Это оно, ИИ ошибся</button>
        </>
      )}

      {!result && (
        <>
          <button className="primary" onClick={takePhoto} disabled={loading}>
            {loading ? 'Смотрю...' : 'Проверить'}
          </button>
          <button onClick={() => goNext(score)} disabled={loading}>Пропустить</button>
        </>
      )}
    </main>
  )
}

export default App