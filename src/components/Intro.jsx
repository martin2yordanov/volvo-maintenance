// What the app is, for someone who has just arrived. index.html carries the same
// text, so it is there before the script runs and for readers without scripts.
export default function Intro() {
  return (
    <div className="auth-intro">
      <h1>🔧 Сервизна книжка</h1>
      <p>Какво е сменено по колата, кога идва следващото обслужване и колко струва.</p>
      <ul>
        <li>Таблица за поддръжка според марката, модела и годината</li>
        <li>Кои смени са просрочени и кои предстоят, по километри и по дата</li>
        <li>Сервизна история, разходи и срокове на документите</li>
        <li>Безплатно, за всяка кола</li>
      </ul>
      <a href="/about">Пробвай как работи</a>
    </div>
  )
}
