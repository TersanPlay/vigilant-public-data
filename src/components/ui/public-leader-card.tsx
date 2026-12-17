import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

type PublicLeaderCardProps = {
  name: string
  role: string
  legalName?: string
  href: string
  sourceLabel: string
  image?: { src: string }
  icon?: ReactNode
}

/** Link card padronizado para autoridades públicas e suas fontes oficiais. */
export function PublicLeaderCard({ name, role, legalName, href, sourceLabel, image, icon }: PublicLeaderCardProps) {
  return (
    <a
      className="public-leader-link"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`${role}: ${name}${legalName ? `, nome civil ${legalName}` : ''}. ${sourceLabel}. Abre em nova aba.`}
    >
      <Card className="public-leader-card">
        <CardContent className="public-leader-card-content">
          <span className="public-leader-visual" aria-hidden="true">
            {image ? <img src={image.src} alt="" loading="lazy"/> : icon}
          </span>
          <span className="public-leader-copy">
            <small>{role}</small>
            <strong>{name}</strong>
            {legalName && <span className="public-leader-legal-name">{legalName}</span>}
            <span className="public-leader-source">{sourceLabel}</span>
          </span>
          <ExternalLink className="public-leader-external" aria-hidden="true"/>
        </CardContent>
      </Card>
    </a>
  )
}
