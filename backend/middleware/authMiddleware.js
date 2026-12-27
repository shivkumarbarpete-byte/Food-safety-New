const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.userId = decoded.id;
      
      // Populate user document for downstream handlers
      try {
        const user = await User.findById(decoded.id).select('-password');
        if (user) {
          req.user = user;
        }
      } catch (dbErr) {
        // Fallback if DB fetch encounters temporary issue
        req.user = { _id: decoded.id };
      }

      return next();
    } catch (error) {
      return res.status(401).json({ message: 'Not authorized, token invalid or expired' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token provided' });
  }
};

// Optional auth: populates req.user if token provided, but allows public access if not
const optionalAuth = async (req, res, next) => {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.userId = decoded.id;
      const user = await User.findById(decoded.id).select('-password');
      if (user) {
        req.user = user;
      }
    } catch (e) {
      // Proceed without user
    }
  }
  next();
};

// Role-based authorization middleware
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    const userRole = req.user && req.user.role ? req.user.role : 'consumer';
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    next();
  };
};

// Optional ESP32 / IoT device API key or authenticated technician middleware
const protectDeviceOrLab = async (req, res, next) => {
  const deviceKey = req.headers['x-device-key'];
  const configuredKey = process.env.LAB_DEVICE_API_KEY || 'foodsafety-esp32-dev-key';
  if (deviceKey && deviceKey === configuredKey) {
    req.isHardwareDevice = true;
    return next();
  }
  return protect(req, res, () => requireRole('lab_technician', 'admin')(req, res, next));
};

module.exports = protect;
module.exports.protect = protect;
module.exports.optionalAuth = optionalAuth;
module.exports.requireRole = requireRole;
module.exports.protectDeviceOrLab = protectDeviceOrLab;
