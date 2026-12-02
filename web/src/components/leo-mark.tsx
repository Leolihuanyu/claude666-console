/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { SVGProps } from 'react'

/**
 * Claude服务站 / 狮子API mark (the site's favicon.svg): an ink tile with an
 * L and a gold dot. Decorative unless given a title.
 */
export function LeoMark(props: SVGProps<SVGSVGElement> & { title?: string }) {
  const { title, ...rest } = props
  return (
    <svg
      viewBox='0 0 64 64'
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <rect width='64' height='64' rx='14' fill='#16161a' />
      <path d='M21 14h7.5v29H45v7H21z' fill='#f8f8f6' />
      <circle cx='44.5' cy='20.5' r='4.5' fill='#b08d57' />
    </svg>
  )
}
