import AppIcon from '@/app/components/AppIcon'

export function PanelSectionHeader({ titulo, descricao, onBack, textoVoltar = 'Voltar aos conteúdos', children }) {
  return (
    <header className="rotina-panel-section-header">
      {onBack && <button className="rotina-panel-back" onClick={onBack} type="button">
        <span aria-hidden="true">←</span> {textoVoltar}
      </button>}
      <div className="rotina-panel-section-title">
        <div>
          <h1>{titulo}</h1>
          {descricao && <p>{descricao}</p>}
        </div>
        {children}
      </div>
    </header>
  )
}

export function PanelEmpty({ icon, title, children }) {
  return (
    <div className="rotina-panel-empty">
      <AppIcon name={icon} size={24} />
      <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
    </div>
  )
}
