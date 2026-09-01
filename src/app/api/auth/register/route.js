import { NextResponse } from 'next/server';
import { hashPassword, generateToken } from '../../../../lib/auth';
import { createUser, getUserByEmail } from '../../../../lib/db/users';
import { createVendor } from '../../../../lib/db/vendors';

export async function POST(request) {
  try {
    const body = await request.json();
    const { email, password, firstName, lastName, phone, termsAccepted, registerAsVendor } = body;

    if (!email || !password || !firstName || !lastName) {
      return NextResponse.json({ error: 'Campos requeridos incompletos' }, { status: 400 });
    }
    if (termsAccepted !== true) {
      return NextResponse.json({ error: 'Debes aceptar los términos' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: 'La contraseña debe tener al menos 8 caracteres' }, { status: 400 });
    }

    const existing = await getUserByEmail(email);
    if (existing) {
      return NextResponse.json({ error: 'Ya existe una cuenta con este email' }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const role = registerAsVendor ? 'vendor' : 'user';

    const user = await createUser({
      email: email.toLowerCase(),
      password_hash: passwordHash,
      first_name: firstName,
      last_name: lastName,
      phone: phone || null,
      terms_accepted_at: new Date().toISOString(),
      role
    });

    if (registerAsVendor) {
      const slug = `${firstName}-${lastName}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      await createVendor({
        userId: user.id,
        displayName: `${firstName} ${lastName}`,
        slug: `${slug}-${Date.now().toString(36)}`
      });
    }

    const token = generateToken(user);
    return NextResponse.json({ user, token, message: 'Registro exitoso' }, { status: 201 });
  } catch (error) {
    console.error('Register error:', error);
    return NextResponse.json({ error: 'Error al registrar' }, { status: 500 });
  }
}
