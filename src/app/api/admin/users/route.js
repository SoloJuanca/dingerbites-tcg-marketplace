import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listUsersAdmin, updateUser, getUserById } from '../../../../lib/db/users';

// GET /api/admin/users?page&limit&search&status&sortBy&sortOrder
export async function GET(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    return NextResponse.json(await listUsersAdmin(Object.fromEntries(new URL(request.url).searchParams)));
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: 'No se pudieron cargar los usuarios' }, { status: 500 });
  }
}

// PUT /api/admin/users - { userId, is_active?, is_verified? }
export async function PUT(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const { userId, is_active: isActive, is_verified: isVerified } = await request.json().catch(() => ({}));
    if (!(await getUserById(userId))) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }
    if (userId === admin.id && isActive === false) {
      return NextResponse.json({ error: 'No puedes desactivar tu propia cuenta' }, { status: 400 });
    }

    const user = await updateUser(userId, {
      is_active: isActive === undefined ? undefined : Boolean(isActive),
      is_verified: isVerified === undefined ? undefined : Boolean(isVerified)
    });
    return NextResponse.json({ success: true, user });
  } catch (error) {
    console.error('Error updating user:', error);
    return NextResponse.json({ error: 'No se pudo actualizar el usuario' }, { status: 500 });
  }
}
