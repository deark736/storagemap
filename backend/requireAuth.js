const { getSessionToken, getSessionUser } = require('./sessions');

function requireAuth(db) {
  return (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');

      const token = getSessionToken(req);
      const user = getSessionUser(db, token);

      if (!user) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      req.user = user;

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = requireAuth;
