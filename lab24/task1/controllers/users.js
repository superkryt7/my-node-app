'use strict';

const User = require('../models/user');

const { NotFoundError } = User.errors;

async function list(ctx) {
  const users = await User.findAll();
  ctx.body = { data: users };
}

async function getById(ctx) {
  const user = await User.findById(ctx.params.id);
  if (!user) throw new NotFoundError('User not found');
  ctx.body = { data: user };
}

async function create(ctx) {
  const user = await User.create(ctx.request.body);
  ctx.status = 201;
  ctx.body = { data: user };
}

async function update(ctx) {
  const user = await User.update(ctx.params.id, ctx.request.body);
  ctx.body = { data: user };
}

async function remove(ctx) {
  const user = await User.delete(ctx.params.id);
  ctx.body = { data: user };
}

module.exports = {
  list,
  getById,
  create,
  update,
  remove,
};
