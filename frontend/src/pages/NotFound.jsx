import { Link } from "react-router-dom";
import { motion } from "framer-motion";

function NotFound() {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-br from-slate-900 via-blue-900 to-cyan-700 text-white px-6">
      <div className="text-center">
        <motion.h1
          className="text-8xl sm:text-9xl font-extrabold"
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 12 }}
        >
          404
        </motion.h1>
        <p className="text-3xl mt-4 font-bold">Page Not Found</p>
        <p className="mt-4 text-gray-200">The page you&apos;re looking for doesn&apos;t exist.</p>
        <motion.div className="inline-block" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
          <Link
            to="/"
            className="inline-block mt-8 bg-cyan-500 hover:bg-cyan-600 px-8 py-4 rounded-xl font-bold transition-colors"
          >
            🏠 Go Back Home
          </Link>
        </motion.div>
      </div>
    </div>
  );
}

export default NotFound;
