export default function FormInput({ label, id, type = "text", optional = false, ...props }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm text-muted">
        {label} {optional && <span className="text-muted">(Optional)</span>}
      </label>
      <input 
        id={id} 
        name={id} 
        type={type} 
        className="w-full bg-transparent border border-line-dark rounded-xl py-2.5 px-3.5 text-sm text-text-on-dark placeholder:text-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all [color-scheme:dark]" 
        {...props}
      />
    </div>
  );
}