import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { styled } from 'styled-components'

export const Route = createFileRoute('/')({ component: Home })

const Counter = styled.button`
  padding: 1rem 2rem;
  border: none;
  border-radius: 0.5rem;
  color: white;
  background-color: rebeccapurple;
  cursor: pointer;
`

function Home() {
  const [count, setCount] = useState(0)
  return <Counter onClick={() => setCount(count + 1)}>Count: {count}</Counter>
}
