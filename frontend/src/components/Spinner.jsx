function Spinner({ className = "w-5 h-5", label }) {
  return (
    <span className="inline-flex items-center gap-2" role="status">
      <span
        className={`${className} border-[3px] border-current border-t-transparent rounded-full animate-spin`}
        aria-hidden="true"
      />
      {label && <span>{label}</span>}
    </span>
  );
}

export default Spinner;
