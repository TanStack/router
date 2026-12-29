import {
  HeadContent,
  Link,
  Outlet,
  createRootRoute,
} from '@tanstack/react-router'

export const Route = createRootRoute({ component: Root })

const deep = '/d/e/f/g/h/i'

function Root() {
  return (
    <>
      <HeadContent />
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        <Link to="/n" data-testid="to-n">
          none
        </Link>
        <Link to="/al" data-testid="to-al">
          async loader
        </Link>
        <Link to="/bl" data-testid="to-bl">
          beforeLoad
        </Link>
        <Link to="/abl" data-testid="to-abl">
          async beforeLoad
        </Link>
        <Link to="/hd" data-testid="to-hd">
          head
        </Link>
        <Link to="/q" search={{ x: 1 }} data-testid="to-q-1">
          search 1
        </Link>
        <Link to="/q" search={{ x: 2 }} data-testid="to-q-2">
          search 2
        </Link>
        <Link to={`${deep}/a`} data-testid="to-da">
          deep a
        </Link>
        <Link to={`${deep}/b`} data-testid="to-db">
          deep b
        </Link>
        <Link to="/guard/a" data-testid="to-ga">
          guarded a
        </Link>
        <Link to="/guard/b" data-testid="to-gb">
          guarded b
        </Link>
        <Link to="/guard/l" data-testid="to-gl">
          guarded split loader
        </Link>
        <Link to="/u" data-testid="to-u">
          unguarded split
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
