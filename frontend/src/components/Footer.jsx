import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

function Footer() {
  const { user } = useSelector(state => state.auth);

  return <footer className="footer">{!user && <Link to="/login">Staff login</Link>}</footer>;
}

export default Footer;
