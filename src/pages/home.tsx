// src/pages/home.tsx
import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { 
  FiSmartphone, FiCode, FiShield, FiLink, 
  FiZap, FiCpu, FiMaximize, FiMoon, FiUser
} from "react-icons/fi";
import { heroVariants, gridVariants, cardVariants, socialIconVariants } from "@animations/home";
import { GithubIcon, GoogleIcon, YahooIcon } from "@ui/icon";
import { Link } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@lib/firebase";


interface FeatureCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}

const FeatureCard: React.FC<FeatureCardProps> = ({ icon, title, description, children }) => (
  <motion.div 
    variants={cardVariants}
    className="home-card"
  >
    <div className="card-header">
      <div className="card-icon-wrapper">{icon}</div>
      <h3 className="home-card-title">{title}</h3>
    </div>
    {children}
    <p className="home-card-text">{description}</p>
  </motion.div>
);

const Home: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => setSignedIn(Boolean(user))), []);

  const features = [
    { icon: <FiSmartphone size={20} />, title: "Mobile First", description: "Optimized for high performance mobile hardware with a minimalist software footprint" },
    { icon: <FiZap size={20} />, title: "Supported High Speed", description: "Experience lightning fast Hot Module Replacement for near instant development cycles" },
    { icon: <FiCode size={20} />, title: "Clean Architecture", description: "Modular code structure using centralized routing and advanced directory mapping" },
    { icon: <FiMaximize size={20} />, title: "Fully Responsive", description: "Seamless layout transitions engineered for Desktop Tablet and Android displays" },
    { icon: <FiUser size={20} />, title: "User Friendly", description: "Expertly crafted for a seamless experience a website built entirely through AI assistance" },
    { icon: <FiMoon size={20} />, title: "Adaptive Theming", description: "Auto detects system preferences to switch between elegant Dark and Light modes" },
    { icon: <FiShield size={20} />, title: "Advanced Security", description: "Robust data protection featuring secure dashboard routes and token based validation" },
    { icon: <FiCpu size={20} />, title: "Low Overhead", description: "Sustainably engineered to maximize performance while minimizing CPU and RAM usage" }
  ];

  return (
    <div className="home-container global-page">
      <motion.main className="home-hero" variants={heroVariants} initial="initial" animate="animate">
        <motion.div
          variants={heroVariants}
          initial="initial"
          animate="animate"
          style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
        >
          <h1 className="home-title">Development <span>Environment</span></h1>
          <p className="home-subtitle">
            Your gateway to my development world. Built for a seamless experience and ease of use.
            Sign in to unlock the full experience, with more projects constantly in the works.
          </p>
          <div className="home-stats">
            <div><strong>9</strong><span>Tools in one place</span></div>
            <div><strong>3</strong><span>Cloud sources</span></div>
            <div><strong>24/7</strong><span>Always ready</span></div>
          </div>
          <div className="home-actions">
            <Link className="home-cta home-cta--primary" to={signedIn ? "/dashboard" : "/login"}>{signedIn ? "Open Dashboard" : "Sign in"}</Link>
          </div>
        </motion.div>

        <motion.div className="home-section-head" variants={gridVariants} initial="hidden" animate="visible">
          <h2>Everything, in one workspace</h2>
          <p>Cloud files, AI chat, downloads, and code tools — designed to stay fast and simple on any screen.</p>
        </motion.div>

        <motion.div
          className="home-grid"
          variants={gridVariants}
          initial="hidden"
          animate="visible"
        >
          {features.map((item, index) => (
            <FeatureCard 
              key={index}
              icon={item.icon}
              title={item.title}
              description={item.description}
            />
          ))}

          <FeatureCard 
            icon={<FiLink size={20} />} 
            title="Quick Connect"
            description="Securely authenticate through official identity providers in a single tap"
          >
            <div className="social-wrapper">
              <motion.div variants={socialIconVariants} whileHover="hover" whileTap="tap"><YahooIcon /></motion.div>
              <motion.div variants={socialIconVariants} whileHover="hover" whileTap="tap"><GithubIcon /></motion.div>
              <motion.div variants={socialIconVariants} whileHover="hover" whileTap="tap"><GoogleIcon /></motion.div>
            </div>
          </FeatureCard>
        </motion.div>
      </motion.main>

      <footer className="home-footer">
        <p>© {currentYear}{" "}WarthaDev • Engineering with Passion</p>
      </footer>
    </div>
  );
};

export default Home;
