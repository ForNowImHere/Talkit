const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const SECRET = 'supersecret123'; // change in production
app.use(express.json());
app.use(cookieParser());

// In-memory database
let users = {}; // { username: { passwordHash, friends: [] } }
let rooms = {}; // { roomId: [username] }

// -------- HTML embedded in server --------
const signupHTML = `
<!DOCTYPE html>
<html>
<head><title>Signup</title></head>
<body>
<h2>Signup</h2>
<input id="user" placeholder="Username"/><br/>
<input id="pass" type="password" placeholder="Password"/><br/>
<button onclick="signup()">Signup</button>
<script>
async function signup(){
    const res = await fetch('/signup', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:document.getElementById('user').value,password:document.getElementById('pass').value})
    });
    alert(await res.text());
}
</script>
</body>
</html>
`;

const loginHTML = `
<!DOCTYPE html>
<html>
<head><title>Login</title></head>
<body>
<h2>Login</h2>
<input id="user" placeholder="Username"/><br/>
<input id="pass" type="password" placeholder="Password"/><br/>
<button onclick="login()">Login</button>
<script>
async function login(){
    const res = await fetch('/login', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:document.getElementById('user').value,password:document.getElementById('pass').value})
    });
    alert(await res.text());
}
</script>
</body>
</html>
`;

const roomHTML = (roomId, username) => `
<!DOCTYPE html>
<html>
<head>
<title>Room ${roomId}</title>
<script src="/socket.io/socket.io.js"></script>
</head>
<body>
<h2>Room ${roomId}</h2>
<div id="chat" style="height:300px;overflow:auto;border:1px solid #ccc;padding:10px"></div>
<input id="msg" placeholder="Type message"/><button onclick="sendMsg()">Send</button>

<script>
const socket = io();
const username = "${username}";
const roomId = "${roomId}";

socket.emit('join-room', { roomId, username });

socket.on('chat-message', data => {
    const div = document.createElement('div');
    div.textContent = data.username + ': ' + data.msg;
    document.getElementById('chat').appendChild(div);
});

function sendMsg(){
    const msg = document.getElementById('msg').value;
    socket.emit('chat-message', msg);
    document.getElementById('msg').value='';
}
</script>
</body>
</html>
`;

// -------- Routes --------
app.get('/signup', (req,res)=>res.send(signupHTML));
app.get('/login', (req,res)=>res.send(loginHTML));

app.post('/signup', async (req,res)=>{
    const { username, password } = req.body;
    if(users[username]) return res.status(400).send('User exists');
    const hash = await bcrypt.hash(password,10);
    users[username] = { passwordHash: hash, friends: [] };
    res.send('OK');
});

app.post('/login', async (req,res)=>{
    const { username, password } = req.body;
    const user = users[username];
    if(!user) return res.status(400).send('No user');
    const match = await bcrypt.compare(password,user.passwordHash);
    if(!match) return res.status(400).send('Wrong password');
    const token = jwt.sign({ username }, SECRET);
    res.cookie('token', token, { httpOnly:true });
    res.send('OK');
});

app.post('/room', (req,res)=>{
    const token = req.cookies.token;
    if(!token) return res.status(401).send('Not logged in');
    const { username } = jwt.verify(token, SECRET);
    const roomId = uuidv4();
    rooms[roomId] = [username];
    res.json({ roomId });
});

app.get('/room/:id', (req,res)=>{
    const token = req.cookies.token;
    if(!token) return res.status(401).send('Not logged in');
    const { username } = jwt.verify(token, SECRET);
    res.send(roomHTML(req.params.id, username));
});

// -------- Socket.io --------
io.on('connection', socket => {
    socket.on('join-room', ({ roomId, username })=>{
        socket.join(roomId);
        socket.to(roomId).emit('chat-message',{username:'[System]',msg:`${username} joined`});
        socket.on('chat-message', msg=>{
            socket.to(roomId).emit('chat-message',{username,msg});
        });
    });
});

// -------- Start server --------
server.listen(3000, ()=>console.log('Server running on http://localhost:3000'));
