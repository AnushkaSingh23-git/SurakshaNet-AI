import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import AnimatedNumber from "../components/AnimatedNumber";
import logo2 from "../assets/logo2.png";
import { useAuthRole } from "../lib/auth";

const cardVariant = {
  hidden: { opacity: 0, y: 40 },
  visible: (i) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.15, duration: 0.6, ease: "easeOut" },
  }),
};

// Entry animation lives on the outer element and hover on the inner one,
// so the staggered entry delay is never re-applied when the hover ends.
function RevealCard({ index, hover, className, children }) {
  return (
    <motion.div
      custom={index}
      variants={cardVariant}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
      className="h-full"
    >
      <motion.div
        whileHover={hover}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
        className={`h-full ${className}`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

function Home() {
  const role = useAuthRole();
  const startPath = role === "police" ? "/dashboard" : role === "citizen" ? "/portal" : "/role-selection";
  const startLabel = role ? "Open My Dashboard" : "Get Started";

  return (
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-br from-blue-900 via-blue-700 to-cyan-500 text-white">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 sm:py-24 flex flex-col lg:flex-row items-center justify-between">
        <motion.div
          className="lg:w-1/2"
          initial={{ opacity: 0, x: -80 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        >
          <h1 className="text-5xl sm:text-6xl font-extrabold leading-tight">
            SurakshaNet AI
          </h1>

          <p className="mt-8 text-xl sm:text-2xl text-blue-100">
            AI Powered Digital Fraud Detection & Cyber Crime Intelligence
            Platform
          </p>

          <p className="mt-6 text-lg text-blue-200">
            Detect scam messages, analyze screenshots, monitor fraud networks
            and protect citizens from Digital Arrest Scams.
          </p>

          <div className="mt-10 flex gap-5 flex-wrap">
            <motion.div whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.95 }}>
              <Link
                to={startPath}
                className="inline-block bg-white text-blue-700 px-8 py-4 rounded-xl font-bold shadow-xl hover:shadow-2xl transition-shadow"
              >
                🚀 {startLabel}
              </Link>
            </motion.div>
          </div>
        </motion.div>

        <motion.div
          className="lg:w-1/2 flex justify-center mt-16 lg:mt-0"
          initial={{ opacity: 0, x: 80 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8, ease: "easeOut", delay: 0.1 }}
        >
          <motion.div
            className="bg-white/10 backdrop-blur-lg rounded-3xl p-12 shadow-2xl"
            animate={{
              y: [0, -12, 0],
            }}
            transition={{
              repeat: Infinity,
              duration: 4,
              ease: "easeInOut",
            }}
          >
            <img
              src={logo2}
              alt="SurakshaNet AI"
              className="h-44 sm:h-60 w-auto object-contain mx-auto"
            />

            <p className="text-center mt-6 text-2xl font-semibold">
              Secure India with AI
            </p>
          </motion.div>
        </motion.div>
      </section>

      {/* Features */}

      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 sm:py-20">
        <h2 className="text-3xl sm:text-4xl font-bold text-center mb-12 sm:mb-16">
          Platform Features
        </h2>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
          {[
            ["📝", "AI Detection", "Analyze suspicious messages instantly."],
            ["🖼", "Screenshot Reader", "AI reads and checks scam screenshots."],
            ["🗺", "Heatmap", "View fraud hotspots across India."],
            ["🕸", "Network Graph", "Visualize fraud connections."],
          ].map((item, index) => (
            <RevealCard key={index} index={index} hover={{ y: -10 }} className="bg-white/10 rounded-2xl p-8 backdrop-blur-md shadow-xl">
              <div className="text-5xl">{item[0]}</div>

              <h3 className="text-2xl font-bold mt-5">{item[1]}</h3>

              <p className="mt-4">{item[2]}</p>
            </RevealCard>
          ))}
        </div>
      </section>

      {/* How It Works */}

      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 sm:py-20">
        <h2 className="text-3xl sm:text-4xl font-bold text-center mb-12 sm:mb-16">How It Works</h2>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {[
            [
              "📝",
              "Enter Data",
              "Paste a scam message or upload a screenshot.",
            ],
            ["🤖", "AI Analysis", "AI detects fraud indicators."],
            ["📊", "Risk Report", "View score and recommendations."],
            ["🚨", "Report Scam", "Send report to police dashboard."],
          ].map((step, index) => (
            <RevealCard key={index} index={index} hover={{ scale: 1.04 }} className="bg-white/10 rounded-2xl p-8 text-center backdrop-blur-md shadow-xl">
              <div className="text-5xl mb-4">{step[0]}</div>

              <h3 className="text-2xl font-bold">{step[1]}</h3>

              <p className="mt-4">{step[2]}</p>
            </RevealCard>
          ))}
        </div>
      </section>

      {/* Statistics */}

      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 sm:py-20">
        <h2 className="text-3xl sm:text-4xl font-bold text-center mb-12 sm:mb-16">
          Platform Statistics
        </h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-8">
          {[
            [1200, "+", "Reports"],
            [98, "%", "Accuracy"],
            [500, "+", "Networks"],
            ["24×7", "", "Monitoring"],
          ].map((item, index) => (
            <RevealCard key={index} index={index} hover={{ scale: 1.05 }} className="bg-white/10 rounded-2xl p-8 text-center shadow-xl">
              <h3 className="text-4xl sm:text-5xl font-bold tabular-nums">
                {typeof item[0] === "number" ? (
                  <AnimatedNumber value={item[0]} suffix={item[1]} duration={2} />
                ) : (
                  item[0]
                )}
              </h3>

              <p className="mt-3">{item[2]}</p>
            </RevealCard>
          ))}
        </div>
      </section>

      {/* Footer */}

      <footer className="bg-blue-950 py-10 px-6">
        <div className="max-w-7xl mx-auto flex flex-col items-center text-center">
          <img src={logo2} alt="SurakshaNet AI" className="h-16 w-auto mb-4" />

          <h2 className="text-3xl font-bold text-white">SurakshaNet AI</h2>

          <p className="mt-3 text-blue-200">
            AI Powered Digital Fraud Detection Platform
          </p>

          <p className="mt-8 text-blue-300">
            © {new Date().getFullYear()} SurakshaNet AI • Secure India with AI • Cyber Helpline 1930
          </p>
        </div>
      </footer>
    </div>
  );
}

export default Home;
