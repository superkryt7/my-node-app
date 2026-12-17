'use strict';

const { EventEmitter } = require('events');
const nodemailer = require('nodemailer');
const { getConfig } = require('../config');
const { logger } = require('../utils/logger');

const notificationBus = new EventEmitter();
notificationBus.setMaxListeners(50);

function createTransporter(config = getConfig(), nodemailerLib = nodemailer) {
  const smtp = config.smtp || {};
  if (smtp.host) {
    return nodemailerLib.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: Boolean(smtp.secure),
      auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    });
  }
  return nodemailerLib.createTransport({ jsonTransport: true });
}

function createNotificationService(options = {}) {
  const config = options.config || getConfig();
  const targetLogger = options.logger || logger;
  const bus = options.bus || notificationBus;
  const transporter = options.transporter || createTransporter(config, options.nodemailer || nodemailer);
  const transportName = options.transportName || (config.smtp && config.smtp.host ? 'smtp' : 'json');
  const from = (config.smtp && config.smtp.from) || 'no-reply@student.example';

  async function sendEmail(to, subject, text = '', html) {
    const startedAt = new Date();
    try {
      const info = await transporter.sendMail({
        from,
        to,
        subject,
        text,
        html: html || undefined,
      });
      const payload = {
        to,
        subject,
        text,
        sentAt: startedAt.toISOString(),
        messageId: info && info.messageId ? info.messageId : null,
        transport: transportName,
        delivered: true,
      };
      targetLogger.info(`[SERVICE] Email отправлен: ${to}`, {
        subject,
        transport: transportName,
        messageId: payload.messageId,
      });
      return payload;
    } catch (error) {
      targetLogger.error(`[SERVICE] Ошибка отправки email: ${to}`, {
        subject,
        error: error.message,
      });
      return {
        to,
        subject,
        text,
        sentAt: startedAt.toISOString(),
        messageId: null,
        transport: transportName,
        delivered: false,
        error: error.message,
      };
    }
  }

  function notify(type, data) {
    const event = { type, data, at: new Date().toISOString() };
    bus.emit('notification', event);
    return event;
  }

  function onNotification(handler) {
    bus.on('notification', handler);
    return () => bus.off('notification', handler);
  }

  return {
    sendEmail,
    notify,
    onNotification,
    transporter,
  };
}

const notificationService = createNotificationService();

// Совместимые экспорты для тестов и внешних вызовов
module.exports = {
  createNotificationService,
  createTransporter,
  notificationBus,
  notificationService,
  sendEmail: notificationService.sendEmail,
  notify: notificationService.notify,
  onNotification: notificationService.onNotification,
  sendEmailNotification: notificationService.sendEmail,
  emitNotification: notificationService.notify,
  subscribeNotifications: notificationService.onNotification,
};
