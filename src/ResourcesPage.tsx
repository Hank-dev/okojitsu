import resourceData from './data/resources.json'

type Resource = { title: string; role?: string; meta?: string; handle?: string; text: string; links: { label: string; url: string }[] }
type ResourceSection = { title: string; grid?: boolean; items: Resource[] }

const SECTIONS = resourceData as ResourceSection[]
const SOURCE_DOCUMENT = 'https://docs.google.com/document/d/10x8E97LfgZ7MycaNCqrEbS-hUZPXnVtuFE_Pvd8_V8Q/edit?usp=sharing'

const external = { target: '_blank', rel: 'noopener noreferrer' }

export const MEME_IMAGES = [
  { src: '/img/meme-1.jpg', title: 'CLA Flowchart' },
  { src: '/img/meme-2.jpg', title: 'No Drilling' },
  { src: '/img/meme-3.jpg', title: 'Invariants' },
  { src: '/img/meme-4.jpg', title: 'Live Work Only' },
  { src: '/img/meme-5.jpg', title: 'Greg Energy' },
  { src: '/img/meme-6.jpg', title: 'Ecological BJJ' },
]

export default function ResourcesPage({ onOpenSeminars }: { onOpenSeminars?: () => void }) {
  return (
    <div className="resources-page">
      <h1>Resources</h1>
      <p className="resources-intro">Seminar breakdowns, books, podcasts, videos, articles, memes, and people behind this project.</p>
      <div className="resources-featured">
        {onOpenSeminars && (
          <div className="card resources-source">
            <h3>Seminar Breakdowns</h3>
            <p>Full chronological seminar breakdowns from Greg Souders and Deandre Corbe — games, coach cues, Q&amp;A, timestamps, cross-seminar search, and Class Builder handoff.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenSeminars}>Open Seminar Breakdowns →</button>
          </div>
        )}
        <div className="card resources-source">
          <h3>📄 Original Source Document</h3>
          <p>The full Google Doc that started it all — every game, theory section, and coaching principle referenced here.</p>
          <a href={SOURCE_DOCUMENT} {...external} className="btn btn-secondary">Open Original Document ↗</a>
        </div>
      </div>
      {SECTIONS.map(section => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <div className={`resource-list${section.grid ? ' resource-grid' : ''}`}>
            {section.items.map(item => (
              <article key={item.title} className="card resource-card">
                <header>
                  <div>
                    <h3>{item.title}</h3>
                    {item.role && <p className="resource-role">{item.role}</p>}
                    {item.meta && <p className="resource-meta">{item.meta}</p>}
                  </div>
                  {item.handle && <span className="resource-handle">{item.handle}</span>}
                </header>
                <p>{item.text}</p>
                {item.links.length > 0 && <div className="resource-links">
                  {item.links.map(link => <a key={link.url + link.label} href={link.url} {...external} className="btn btn-ghost">{link.label} ↗</a>)}
                </div>}
              </article>
            ))}
          </div>
        </section>
      ))}
      <section className="resources-memes" aria-labelledby="resources-memes-heading">
        <h2 id="resources-memes-heading">Memes</h2>
        <p className="resources-intro">From the doc.</p>
        <div className="meme-grid">
          {MEME_IMAGES.map(meme => (
            <picture key={meme.src}>
              <source srcSet={meme.src.replace(/\.jpg$/, '.webp')} type="image/webp" />
              <img src={meme.src} alt={meme.title} className="meme-img" loading="lazy" decoding="async" />
            </picture>
          ))}
        </div>
      </section>
      <p className="resources-disclaimer">This document was generated using AI to summarise transcripts from Greg Souders, Rob Gray, and other sources. Always verify with the original source material.</p>
    </div>
  )
}
