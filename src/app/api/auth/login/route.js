import { NextResponse } from 'next/server';
import { comparePassword, generateToken } from '../../../../lib/auth';
import { getUserByEmail, updateUser } from '../../../../lib/db/users';

export async function POST(request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json({ error: 'Email y contraseña requeridos' }, { status: 400 });
    }

    const user = await getUserByEmail(email);
    if (!user || !user.is_active) {
      return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
    }

    const valid = await comparePassword(password, user.password_hash);
    if (!valid) {
      return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
    }

    await updateUser(user.id, { last_login_at: new Date().toISOString() });
    const { password_hash, ...safeUser } = user;
    const token = generateToken(safeUser);

    return NextResponse.json({ user: safeUser, token, message: 'Login exitoso' });
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Error al iniciar sesión' }, { status: 500 });
  }
}
