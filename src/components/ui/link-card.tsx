import type { ReactNode } from "react"
import { ArrowRight, ArrowUpRight } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type LinkCardProps = {
  href: string
  title: string
  description: string
  icon: ReactNode
  external?: boolean
}

/** Card de navegação integralmente clicável para dashboards e fontes oficiais. */
export function LinkCard({ href, title, description, icon, external = false }: LinkCardProps) {
  return (
    <a
      className={`service-link${external ? " is-external" : " is-internal"}`}
      href={href}
      aria-label={`${title}. ${external ? "Acessar site oficial, abre em nova aba" : "Abrir dashboard interno"}`}
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      <Card className="service-card">
        <CardHeader>
          <span className="service-icon">{icon}</span>
          <span className="service-arrow" aria-hidden="true">
            {external ? <ArrowUpRight /> : <ArrowRight />}
          </span>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <CardDescription>{description}</CardDescription>
          <span className="service-destination">
            {external ? "Acessar site oficial · nova aba" : "Abrir dashboard interno"}
          </span>
        </CardContent>
      </Card>
    </a>
  )
}
