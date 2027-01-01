import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { listAddresses, createAddress, updateAddress, deleteAddress } from '../../../../lib/db/addresses';

const REQUIRED = ['first_name', 'last_name', 'address_line_1', 'city', 'state', 'postal_code'];
const ADDRESS_TYPES = ['shipping', 'billing'];

const fail = (error, status) => NextResponse.json({ error }, { status });
const isBlank = (value) => !String(value ?? '').trim();

export async function GET(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return fail('Inicia sesión para continuar', 401);
    return NextResponse.json({ addresses: await listAddresses(user.id) });
  } catch (error) {
    console.error('Error fetching addresses:', error);
    return fail('No se pudieron cargar tus direcciones', 500);
  }
}

export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return fail('Inicia sesión para continuar', 401);

    const body = await request.json().catch(() => ({}));
    if (REQUIRED.some((field) => isBlank(body[field]))) {
      return fail('Nombre, apellido, dirección, ciudad, estado y código postal son requeridos', 400);
    }
    if (body.address_type && !ADDRESS_TYPES.includes(body.address_type)) {
      return fail('Tipo de dirección inválido', 400);
    }
    return NextResponse.json({ address: await createAddress(user.id, body) }, { status: 201 });
  } catch (error) {
    console.error('Error creating address:', error);
    return fail('No se pudo guardar la dirección', 500);
  }
}

export async function PUT(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return fail('Inicia sesión para continuar', 401);

    const { address_id: addressId, ...changes } = await request.json().catch(() => ({}));
    if (REQUIRED.some((field) => changes[field] !== undefined && isBlank(changes[field]))) {
      return fail('Nombre, apellido, dirección, ciudad, estado y código postal son requeridos', 400);
    }
    if (changes.address_type && !ADDRESS_TYPES.includes(changes.address_type)) {
      return fail('Tipo de dirección inválido', 400);
    }
    const address = await updateAddress(user.id, addressId, changes);
    if (!address) return fail('Dirección no encontrada', 404);
    return NextResponse.json({ address });
  } catch (error) {
    console.error('Error updating address:', error);
    return fail('No se pudo actualizar la dirección', 500);
  }
}

export async function DELETE(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return fail('Inicia sesión para continuar', 401);

    const addressId = new URL(request.url).searchParams.get('address_id');
    if (!(await deleteAddress(user.id, addressId))) return fail('Dirección no encontrada', 404);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting address:', error);
    return fail('No se pudo eliminar la dirección', 500);
  }
}
