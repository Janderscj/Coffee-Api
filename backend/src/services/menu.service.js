import MenuItem from '#models/menu-Item.model.js';
import mongoose from 'mongoose';
import { bumpMenuCache, withMenuCache } from '#utils/menuCache.js';

const ALLOWED_FIELDS = ['name', 'description', 'price', 'category', 'isSpecial', 'available'];

// Get available menu items
export const getMenuItems = async () => {
  return await withMenuCache(['available'], async () => {
    return await MenuItem.find({ available: true }).lean();
  });
};

// Creates a new menu item with allowed fields. Requires name and price.
export const createMenuItem = async body => {
  if (!body.name || body.price === null || body.price === undefined) {
    const error = new Error('Please add a name and price');
    error.statusCode = 400;
    throw error;
  }

  const allowedData = Object.fromEntries(
    Object.entries(body).filter(([key]) => ALLOWED_FIELDS.includes(key))
  );

  const menuItem = await MenuItem.create(allowedData);
  await bumpMenuCache();
  return menuItem;
};

// Retrieves all menu items including unavailable ones
export const getAllMenuItems = async () => {
  const menuItems = await MenuItem.find();
  return menuItems;
};

// Updates a menu item by ID with allowed fields
export const updateMenuItem = async (id, body) => {
  if (!mongoose.isValidObjectId(id)) {
    const error = new Error('Menu item not found');
    error.statusCode = 404;
    throw error;
  }

  const allowedData = Object.fromEntries(
    Object.entries(body).filter(([key]) => ALLOWED_FIELDS.includes(key))
  );

  const updatedItem = await MenuItem.findByIdAndUpdate(id, allowedData, {
    returnDocument: 'after',
    runValidators: true,
  });

  if (!updatedItem) {
    const error = new Error('Menu item not found');
    error.statusCode = 404;
    throw error;
  }

  await bumpMenuCache();
  return updatedItem;
};

// Deletes a menu item by ID
export const deleteMenuItem = async id => {
  if (!mongoose.isValidObjectId(id)) {
    const error = new Error('Menu item not found');
    error.statusCode = 404;
    throw error;
  }

  const menuItem = await MenuItem.findByIdAndDelete(id);
  if (!menuItem) {
    const error = new Error('Menu item not found');
    error.statusCode = 404;
    throw error;
  }

  await bumpMenuCache();
  return menuItem;
};

// Browse menu items with filtering and pagination
export const browseMenuItems = query => {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || 20, 1), 50);
  const category = query.category || '';

  return withMenuCache(['browse', category, page, limit], async () => {
    const filter = { available: true };
    if (category) filter.category = category;

    const items = await MenuItem.find(filter)
      .select('-__v -createdAt -updatedAt')
      .sort({ price: 1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .lean();

    return { items: items.slice(0, limit), page, limit, hasMore: items.length > limit };
  });
};
