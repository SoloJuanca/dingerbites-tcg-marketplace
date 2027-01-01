import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import {
  deleteBanner,
  updateBanner
} from '../../../../../lib/db/banners';

// PUT /api/admin/banners/[id] - Update home banner
export async function PUT(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    if (body.image_url !== undefined && !body.image_url) {
      return NextResponse.json({ error: 'image_url is required' }, { status: 400 });
    }
    const banner = await updateBanner(id, body);
    if (!banner) {
      return NextResponse.json({ error: 'Banner not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      banner,
      message: 'Banner updated successfully'
    });
  } catch (error) {
    console.error('Error updating home banner:', error);
    return NextResponse.json(
      { error: 'Failed to update banner' },
      { status: 500 }
    );
  }
}

// DELETE /api/admin/banners/[id] - Delete home banner
export async function DELETE(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 401 });
    }

    const { id } = await params;
    if (!(await deleteBanner(id))) {
      return NextResponse.json({ error: 'Banner not found' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      message: 'Banner deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting home banner:', error);
    return NextResponse.json(
      { error: 'Failed to delete banner' },
      { status: 500 }
    );
  }
}
