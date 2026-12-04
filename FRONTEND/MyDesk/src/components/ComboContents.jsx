import { quantity } from '../utils/commercial.js'

export default function ComboContents({ components }) {
  return <ul className="combo-contents" aria-label="Productos por combo">
    {components.map(row => <li key={row.itemId}>{quantity(row.quantity)} × {row.name}</li>)}
  </ul>
}
