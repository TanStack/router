import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/middleware/')({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div className="p-8">
      <h1 className="font-bold text-lg">
        Server functions middleware E2E tests
      </h1>
      <ul className="list-disc p-4">
        <li>
          <Link
            from={Route.fullPath}
            to="./client-middleware-router"
            data-testid="client-middleware-router-link"
          >
            Client Middleware has access to router instance
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./send-serverFn"
            data-testid="send-serverFn-link"
          >
            Client Middleware can send server function reference in context
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./request-middleware"
            data-testid="request-middleware-link"
            reloadDocument={true}
          >
            Request Middleware in combination with server function
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./server-import-middleware"
            data-testid="server-import-middleware-link"
          >
            Server imports in middleware are stripped from client build
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./middleware-factory"
            data-testid="middleware-factory-link"
          >
            Middleware factories with server imports are stripped from client
            build
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./redirect-with-middleware"
            data-testid="redirect-with-middleware-link"
          >
            Redirect via server function with middleware
          </Link>
        </li>
        <li>
          <Link
            from={Route.fullPath}
            to="./function-metadata"
            data-testid="function-metadata-link"
          >
            Function middleware receives functionId and filename
          </Link>
        </li>
      </ul>
    </div>
  )
}
