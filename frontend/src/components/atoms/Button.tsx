interface ButtonProps {
  text: string;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  disabled?: boolean;
  fnClick?: () => void;
}

export const Button = ({
  text,
  type = 'button',
  className = 'primary-btn',
  disabled = false,
  fnClick,
}: ButtonProps) => {
  return (
    <button
      type={type}
      className={className}
      disabled={disabled}
      onClick={fnClick}
    >
      {text}
    </button>
  );
};

