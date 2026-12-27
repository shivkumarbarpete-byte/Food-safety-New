const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Generate JWT Token
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
};

// @desc   Register new user
// @route  POST /api/auth/signup
exports.signup = async (req, res) => {
  try {
    const { username, email, password, role, allergens, dietaryPreferences, customBlockedIngredients } = req.body;

    // Basic validation
    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Please fill all required fields (username, email, password)' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists with this email or username' });
    }

    // Hash the password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user with optional role, allergy / dietary setup
    const assignedRole = ['consumer', 'lab_technician', 'admin'].includes(role) ? role : 'consumer';
    const user = await User.create({
      username,
      email,
      password: hashedPassword,
      role: assignedRole,
      allergens: Array.isArray(allergens) ? allergens : [],
      dietaryPreferences: Array.isArray(dietaryPreferences) ? dietaryPreferences : [],
      customBlockedIngredients: Array.isArray(customBlockedIngredients) ? customBlockedIngredients : [],
    });

    // Generate token
    const token = generateToken(user._id);

    res.status(201).json({
      message: 'User registered successfully',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        allergens: user.allergens,
        dietaryPreferences: user.dietaryPreferences,
        customBlockedIngredients: user.customBlockedIngredients,
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Login user
// @route  POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Compare password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Generate token
    const token = generateToken(user._id);

    res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        allergens: user.allergens,
        dietaryPreferences: user.dietaryPreferences,
        customBlockedIngredients: user.customBlockedIngredients,
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get current user profile (including allergens & dietary preferences)
// @route  GET /api/auth/profile
exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Update user allergens and dietary preferences
// @route  PUT /api/auth/preferences
exports.updatePreferences = async (req, res) => {
  try {
    const { allergens, dietaryPreferences, customBlockedIngredients } = req.body;

    const updates = {};
    if (allergens !== undefined) updates.allergens = allergens;
    if (dietaryPreferences !== undefined) updates.dietaryPreferences = dietaryPreferences;
    if (customBlockedIngredients !== undefined) updates.customBlockedIngredients = customBlockedIngredients;

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json({
      success: true,
      message: 'Preferences updated successfully',
      user,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update preferences', error: error.message });
  }
};
