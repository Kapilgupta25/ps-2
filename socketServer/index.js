import express from "express"
import http from "http"
import dotenv from "dotenv"
import { Server } from "socket.io"
import axios from "axios"

dotenv.config()

import mongoose from "mongoose"
import User from "./models/user.models.js"

await mongoose.connect(process.env.MONGODB_URL)
const app=express()
app.use(express.json())
const server=http.createServer(app)
const port=process.env.PORT || 5000

const io=new Server(server,{
    cors:{
        origin:process.env.NEXT_BASE_URL
    }
})



app.post("/emit", async (req, res) => {
  const { userId, event, data } = req.body;

  try {
    const user = await User.findById(userId);

    if (user?.socketId) {
      io.to(user.socketId).emit(event, data);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false });
  }
});

io.on("connection", (socket) => {
  socket.currentTypingRide = null;
  socket.currentTypingSender = null;

  socket.on("identity", async (userId) => {

    socket.userId = userId

    await User.findByIdAndUpdate(userId, {
      socketId: socket.id,
      isOnline: true
    })

  })

// server.js — sab jagah ek hi format rakho

  socket.on("join-booking", (bookingId) => {

    if (socket.currentRoom) {
      socket.leave(socket.currentRoom);
    }

    socket.currentRoom = `booking-${bookingId}`;
    socket.join(socket.currentRoom);

    console.log(`${socket.id} joined ${socket.currentRoom}`);
  });

  socket.on("driver-location-update", (data) => {
    if (
      !data?.bookingId ||
      data.latitude == null ||
      data.longitude == null
    ) return;

    io.to(`booking-${data.bookingId}`).emit("driver-location", {
      latitude: data.latitude,
      longitude: data.longitude,
      status: "arriving",
    });
  });

  socket.on("chat-message", (msg) => {
    console.log("chat to room:", `booking-${msg.rideId}`);
    io.to(`booking-${msg.rideId}`).emit("chat-message", msg);  // ← prefix add karo
  });

  socket.on("typing-start", ({ rideId, sender }) => {
    if (!rideId || !sender) return;
    socket.currentTypingRide = rideId;  
    socket.currentTypingSender = sender;

    socket.to(`booking-${rideId}`).emit("typing-start", {
      sender,
    });
  });


  socket.on("disconnect", async () => {

    if (socket.currentTypingRide) {
      socket.to(`booking-${socket.currentTypingRide}`).emit("typing-stop", {
        sender: socket.currentTypingSender,
      });
    }

    if (!socket.userId) return;

    await User.findByIdAndUpdate(socket.userId, {
      isOnline: false,
      socketId: null,
    });

  });

  socket.on("typing-stop", ({ rideId, sender }) => {
    if (!rideId || !sender) return;

    socket.currentTypingRide = null;
    socket.currentTypingSender = null;

    socket.to(`booking-${rideId}`).emit("typing-stop", {
      sender,
    });
  });


  socket.on("update-location", async ({ latitude, longitude }) => {

    if (!socket.userId) return

    await User.findByIdAndUpdate(socket.userId, {
      location: {
        type: "Point",
        coordinates: [longitude, latitude]
      }
    })

  })
 
})

server.listen(port,()=>{
    console.log("server started at",port)
})
