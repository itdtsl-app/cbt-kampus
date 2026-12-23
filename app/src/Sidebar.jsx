import Icon from './Icon.jsx'

const initials = n => n.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')

// groups: [[label, [item, ...]], ...]; logo: elemen logo (disuntikkan agar komponen ini murni)
export default function Sidebar({ groups, page, onGo, profile, roleLabel, institution, term, logo, onLogout, open }) {
  return (
    <aside className={`side ${open ? 'open' : ''}`}>
      <div className="brand2">
        <span className="logo-box">{logo}</span>
        <div><b>{institution}</b>{term && <small>{term}</small>}</div>
      </div>
      <nav>
        {groups.map(([label, list]) => (
          <div key={label}>
            <div className="navgroup">{label}</div>
            {list.map(m => (
              <button key={m.id} className={`navbtn ${m.id === page ? 'active' : ''}`} onClick={() => onGo(m.id)}>
                <Icon name={m.icon} size={18} /><span>{m.label}</span></button>))}
          </div>))}
      </nav>
      <div className="usercard">
        <span className="avatar">{initials(profile.full_name)}</span>
        <div><b>{profile.full_name}</b><small>{roleLabel}</small></div>
        <button className="iconbtn" title="Keluar" onClick={onLogout}><Icon name="logout" size={18} /></button>
      </div>
    </aside>
  )
}
