import { createRoot } from 'react-dom/client'
// (the tokens, the first screen's faces and its styles are in index.html itself: tools/page)
import './styles/faces-later.css'
import './ui/ui.css'
import { App } from './App'
import { page } from './ui/firstScreen'

if (page?.arrive() !== false) createRoot(document.getElementById('root')!).render(<App />)
