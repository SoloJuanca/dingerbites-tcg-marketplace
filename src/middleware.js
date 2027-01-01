import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import { requireSecret } from './lib/secrets';

function protectApiRoute(request, allowedRoles) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  }

  let secret;
  try {
    secret = new TextEncoder().encode(requireSecret('JWT_SECRET'));
  } catch (error) {
    console.error(error.message);
    return { error: NextResponse.json({ error: 'Servidor sin configurar' }, { status: 500 }) };
  }

  return jwtVerify(authHeader.substring(7), secret, { algorithms: ['HS256'] })
    .then(({ payload }) => {
      const role = payload.role || 'user';
      if (!allowedRoles.includes(role)) {
        return { error: NextResponse.json({ error: 'Access denied' }, { status: 403 }) };
      }
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-user-id', String(payload.userId || ''));
      requestHeaders.set('x-user-email', String(payload.email || ''));
      requestHeaders.set('x-user-role', role);
      return {
        response: NextResponse.next({ request: { headers: requestHeaders } })
      };
    })
    .catch(() => ({ error: NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 }) }));
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/admin')) {
    const result = await protectApiRoute(request, ['admin', 'superadmin']);
    return result.error || result.response;
  }

  if (pathname.startsWith('/api/vendor')) {
    const result = await protectApiRoute(request, ['vendor', 'admin', 'superadmin']);
    return result.error || result.response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/admin/:path*', '/api/vendor/:path*']
};
