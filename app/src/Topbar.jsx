import Icon from './Icon.jsx'

export default function Topbar({ institution, term, name, onMenu, onPassword, onRefresh }) {
  return (
    <header className="topbar2">
      <button className="iconbtn burger" onClick={onMenu}><Icon name="menu" /></button>
      <div className="inst">{institution}{term && ` (${term})`}</div>
      <div className="topact">
        <span className="chip"><Icon name="user" size={14} /> {name}</span>
        <button className="tbtn" onClick={onPassword}><Icon name="key" size={14} /> Ubah Password</button>
        <button className="tbtn" onClick={onRefresh}><Icon name="refresh" size={14} /> Segarkan</button>
      </div>
    </header>
  )
}
